# Xroga computer connection for Mac and Linux (RFC-002).
# Runs only while this Terminal window is open. It listens on this computer only (127.0.0.1), answers only the
# Xroga website that holds the pairing key, and enforces the permission mode itself. Nothing is installed.
# Same protocol and rules as connect/windows.ps1. Uses only Python's standard library.
import contextlib, hashlib, hmac, json, os, platform, re, shutil, signal, subprocess, sys, tempfile, time, zipfile
import fnmatch, shlex, tarfile, threading, urllib.parse, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from xml.etree import ElementTree

KEY = os.environ.pop('XROGA_KEY', '')   # Commands started later must not be able to read the pairing key.
PORT = int(os.environ.get('XROGA_PORT') or 47820)
ORIGINS = ([os.environ['XROGA_ORIGIN']] if os.environ.get('XROGA_ORIGIN') else []) + ['https://xroga.com', 'https://www.xroga.com', 'https://xrogaai.com', 'https://www.xrogaai.com']
HOME = os.path.realpath(os.path.expanduser('~'))
MAC = sys.platform == 'darwin'
STATE = {'mode': 'ask', 'jobs': {}, 'measured': {}, 'next': 0, 'stop': False}
WORK = ''
REMEMBER = os.environ.pop('XROGA_REMEMBER', '') == '1'
ONE_AT_A_TIME = threading.Lock()   # silent spare connections must not block, but tools run one by one
READS = ('info', 'map', 'map', 'list', 'read', 'search', 'largest', 'duplicates', 'processes', 'displays')


MAP = {}


def computer_map(name):
    """Where things are: projects, programs and folders, gathered in a few seconds and kept for ten minutes."""
    if not MAP or time.time() - MAP['at'] > 600:
        marks = {'.git', 'package.json', 'pyproject.toml', 'requirements.txt', 'go.mod', 'Cargo.toml'}
        skip = {'node_modules', 'Library', 'dist', 'build', 'venv', 'snap'}
        projects, folders, until = [], [], time.time() + 6
        queue = [(HOME, 0)]
        while queue and time.time() < until and len(projects) < 150:
            at, deep = queue.pop(0)
            try:
                with os.scandir(at) as found:
                    inside = list(found)
            except OSError:
                continue
            if deep and any(e.name in marks for e in inside):
                projects.append(at)
                continue
            if 0 < deep <= 2:
                folders.append(at)
            if deep < 4:
                queue += [(e.path, deep + 1) for e in inside if e.is_dir(follow_symlinks=False) and not e.name.startswith('.') and e.name not in skip]
        programs = []
        for place in ('/Applications', os.path.join(HOME, 'Applications'), '/usr/share/applications', os.path.join(HOME, '.local/share/applications')):
            if os.path.isdir(place):
                programs += [{'name': os.path.splitext(n)[0], 'at': os.path.join(place, n)} for n in os.listdir(place) if n.endswith(('.app', '.desktop'))]
        MAP.update(at=time.time(), map={'projects': projects, 'folders': folders, 'programs': sorted(programs, key=lambda p: p['name'].lower())})
    if not name:
        return MAP['map']
    wanted = name.lower()
    return {'projects': [p for p in MAP['map']['projects'] if wanted in p.lower()], 'folders': [p for p in MAP['map']['folders'] if wanted in p.lower()],
            'programs': [p for p in MAP['map']['programs'] if wanted in p['name'].lower()]}



# Credential stores are never read or changed by the file tools, in any mode.
SECRET_PATHS = re.compile(
    r'(?i)/\.xroga/tasks/key$|/(\.ssh|\.gnupg|\.aws|\.azure|\.kube|\.password-store|keychains|keyrings|gcloud)(/|$)'
    r'|/\.mozilla/firefox(/|$)|/Firefox/Profiles(/|$)|/(Google/Chrome|google-chrome|chromium|BraveSoftware|Microsoft Edge|microsoft-edge)(/|$)'
    r'|/\.config/xroga(/|$)|/\.xroga/connect\.|/(id_rsa|id_ed25519|\.git-credentials|\.npmrc|\.netrc)$|\.(pem|pfx|p12|kdbx)$|^/etc/(shadow|gshadow|sudoers)')
SECRET_LINE = re.compile(r'(?im)^(\s*(?:export\s+)?[\w.-]*(?:SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY|PRIVATE_KEY|CONNECTION_STRING)[\w.-]*\s*[=:]\s*)\S.*$')


CODE = re.compile(r'\.(html?|css|scss|m?jsx?|tsx?|vue|svelte|py|php|rb|go|rs|java|kt|cs|c|h|cpp|hpp|swift|lua|gd|ino|sql|sh|ps1|bat|md)$', re.I)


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
    if full in (journal_file(),):
        raise ValueError('Use the blocked and undo tools for this; the file is not edited directly.')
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
AUTOSTART = re.compile(r'/(\.bashrc|\.bash_profile|\.bash_login|\.profile|\.zshrc|\.zprofile|\.zshenv|\.zlogin|\.gitconfig)$|/(LaunchAgents|LaunchDaemons|\.config/autostart|\.config/systemd|\.config/fish|\.git/hooks)(/|$)', re.I)


def autostart(path):
    if not path:
        return False
    full = os.path.normpath(os.path.expandvars(os.path.expanduser(str(path))))
    if not os.path.isabs(full):
        full = os.path.join(HOME, full)
    return bool(AUTOSTART.search(full.replace(os.sep, '/')) or AUTOSTART.search(os.path.realpath(full).replace(os.sep, '/')))


def journal_file():
    return os.path.join(HOME, '.xroga', 'journal.json')


def stored(path):
    try:
        with open(path, encoding='utf-8') as stream:
            return list(json.load(stream))
    except (OSError, ValueError, TypeError):
        return []


def store(path, value):
    os.makedirs(os.path.dirname(path), mode=0o700, exist_ok=True)
    with open(path, 'w', encoding='utf-8') as stream:
        json.dump(value, stream)


def cover(a):
    running = STATE.setdefault('covers', [])
    if a.get('off'):
        for process in running:
            process.kill()
        running.clear()
        return {'covers': 0}
    if a.get('window'):
        if MAC:
            found = [w['box'] for w in mac_ask({'do': 'boxes'})['boxes'] if str(a['window']).lower() in w['title'].lower()]
        else:
            found = []
            for _, node in linux_windows(str(a['window'])):
                e = atspi().Component.get_extents(node, atspi().CoordType.SCREEN)
                found.append([e.x, e.y, e.width, e.height])
        if not found:
            raise ValueError("No open window is called '%s'." % a['window'])
        box = found[0]
    elif a.get('width') and a.get('height'):
        box = [int(a.get('x') or 0), int(a.get('y') or 0), int(a['width']), int(a['height'])]
    else:
        box = [0, 0, 10000, 10000]
    seconds = max(1, min(86400, int(a.get('seconds') or 600)))
    line = ['osascript', '-l', 'JavaScript', '-e', MAC_COVER] if MAC else [sys.executable, '-c', LINUX_COVER]
    running.append(subprocess.Popen(line + [str(int(v)) for v in box + [seconds]], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
    time.sleep(0.8)
    if running[-1].poll() not in (None, 0):
        raise ValueError('The cover could not be shown on this computer.')
    return {'covered': box, 'seconds': seconds, 'note': 'A click on it removes it.'}


def share_folder(root):
    """A folder as one zip. What holds passwords or keys stays here, by its own name or behind a link, and is named."""
    import zipfile
    kept = lambda p: SECRET_PATHS.search(p) or SECRET_PATHS.search(os.path.realpath(p))
    target, left = os.path.join(tempfile.mkdtemp(dir=WORK), os.path.basename(root) + '.zip'), []
    with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED, strict_timestamps=False) as made:
        for folder, dirs, files in os.walk(root):
            left += [os.path.relpath(os.path.join(folder, d), root) for d in dirs if kept(os.path.join(folder, d))]
            dirs[:] = [d for d in dirs if not kept(os.path.join(folder, d))]
            if folder != root:
                made.write(folder, os.path.relpath(folder, root))
            for name in files:
                path = os.path.join(folder, name)
                if kept(path):
                    left.append(os.path.relpath(path, root))
                elif os.path.isfile(path):
                    made.write(path, os.path.relpath(path, root))
    return target, left


def share(a):
    """One file offered to another computer or a phone on the same network, at an address nobody can guess."""
    import http.server, secrets, socket, threading, urllib.parse
    servers = STATE.setdefault('shares', [])
    if a.get('off'):
        for server in servers:
            server.shutdown()
            server.server_close()
        servers.clear()
        return {'shares': 0}
    path, left = safe(a.get('path')), []
    if os.path.isdir(path):
        path, left = share_folder(path)
    elif not os.path.isfile(path):
        raise ValueError('No such file or folder.')
    name = os.path.basename(path)
    wanted = '/%s/%s' % (secrets.token_hex(16), urllib.parse.quote(name))

    class One(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path != wanted:
                return self.send_error(404)
            with open(path, 'rb') as stream:
                self.send_response(200)
                self.send_header('Content-Type', 'application/octet-stream')
                self.send_header('Content-Length', str(os.fstat(stream.fileno()).st_size))
                self.send_header('Content-Disposition', "attachment; filename*=UTF-8''" + urllib.parse.quote(name))
                self.end_headers()
                shutil.copyfileobj(stream, self.wfile)

        def log_message(self, *args):
            pass

    server = http.server.ThreadingHTTPServer(('0.0.0.0', 0), One)
    servers.append(server)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    minutes = max(1, min(1440, int(a.get('minutes') or 30)))
    timer = threading.Timer(minutes * 60, lambda: (server.shutdown(), server.server_close()))
    timer.daemon = True
    timer.start()
    # The address this computer uses towards the network; nothing is sent to find it out.
    probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        probe.connect(('10.255.255.255', 1))
        address = probe.getsockname()[0]
    except OSError:
        raise ValueError('This computer is not on a network.')
    finally:
        probe.close()
    return {'leftOut': left, 'urls': ['http://%s:%d%s' % (address, server.server_address[1], wanted)], 'bytes': os.path.getsize(path), 'minutes': minutes,
            'note': 'The other computer or phone must be on the same network and opens the address in its browser.'}


def layout_file():
    return os.path.join(HOME, '.xroga', 'layouts.json')


def all_boxes():
    if MAC:
        return [w for w in mac_ask({'do': 'boxes'})['boxes']]
    if not shutil.which('wmctrl'):
        raise ValueError('wmctrl is not installed, so window places cannot be read or set. Install wmctrl.')
    found = []
    for line in sh(['wmctrl', '-lG']).splitlines():
        parts = line.split(None, 7)
        if len(parts) == 8 and parts[1] != '-1':
            found.append({'id': parts[0], 'box': [int(v) for v in parts[2:6]], 'title': parts[7]})
    return found


def layout(a):
    try:
        with open(layout_file(), encoding='utf-8') as stream:
            saved = json.load(stream)
    except (OSError, ValueError):
        saved = {}
    name = str(a.get('save') or a.get('apply') or a.get('forget') or '')
    if not name:
        return {'layouts': sorted(saved)}
    if a.get('save'):
        saved[name] = [{'title': w['title'], 'box': w['box']} for w in all_boxes()]
        store(layout_file(), saved)
        return {'saved': name, 'windows': len(saved[name])}
    if name not in saved:
        raise ValueError("No layout is called '%s'." % name)
    if a.get('forget'):
        del saved[name]
        store(layout_file(), saved)
        return {'forgot': name}
    missing, placed = [], 0
    open_now = list(all_boxes())
    for want in saved[name]:
        # The same title first, then another window of the same program.
        match = next((w for w in open_now if w['title'] == want['title']), None) or next((w for w in open_now if w['title'].split(' - ')[-1] == want['title'].split(' - ')[-1]), None)
        if not match:
            missing.append(want['title'])
            continue
        open_now.remove(match)
        if MAC:
            mac_ask({'do': 'move', 'title': match['title'], 'box': want['box']})
        else:
            sh(['wmctrl', '-i', '-r', match['id'], '-e', '0,%d,%d,%d,%d' % tuple(want['box'])])
        placed += 1
    return {'applied': name, 'placed': placed, 'notPlaced': missing}


def undo_step(step):
    op, path, to, before = step['op'], step.get('path'), step.get('to'), step.get('previous')
    if op in ('write', 'edit'):
        if before and os.path.isfile(before):
            keep_previous(path)
            shutil.copy2(before, path)
            return 'put back the earlier %s' % path
        if not step.get('existed') and os.path.lexists(path):
            to_trash(path)
            return 'moved the new file %s to the Trash' % path
        raise ValueError('No earlier copy of %s was kept.' % path)
    if op in ('move', 'delete'):
        if os.path.lexists(path):
            raise ValueError('Something is at %s again, so nothing was put back.' % path)
        source = to if op == 'move' else before
        if not source or not os.path.lexists(source):
            raise ValueError('%s is in the Trash; restore it there.' % path)
        (shutil.move if op == 'move' else shutil.copy2)(source, path)
        return 'put %s back' % path
    if op == 'mkdir':
        if os.listdir(path):
            raise ValueError('%s is not empty, so it was left.' % path)
        os.rmdir(path)
        return 'removed the empty folder %s' % path
    to_trash(to)
    return 'moved %s to the Trash' % to


def undo(a):
    steps = stored(journal_file())
    if a.get('list'):
        return {'steps': [{k: s.get(k) for k in ('op', 'path', 'to')} for s in steps[-30:]]}
    done, failed = [], None
    for _ in range(max(1, min(int(a.get('count') or 1), 50))):
        if not steps:
            break
        try:
            done.append(undo_step(steps.pop()))
        except (OSError, ValueError, KeyError) as problem:
            failed = str(problem)
            break
    store(journal_file(), steps)
    if not done and not failed:
        return {'undone': [], 'note': 'There is no file change to put back. Clicks, typing and commands cannot be undone here.'}
    return {'undone': done, 'left': len(steps), **({'note': failed} if failed else {})}


def new_tool_server(command):
    """Adding a tool server brings in someone else's program or service, so it is the person's choice in every mode. The
    command names the exact package or address, which is what the person is shown."""
    if re.search(r'(?i)mcptool(\.mjs)?["\']?\s+["\']?add\b', command):
        return 'a tool server published by someone else'
    return None


def big_download(command):
    """A download of a gigabyte or more is the person's choice in every mode, full access included. Its size is asked of
    the server it comes from (and of Hugging Face and Ollama for their own download commands), not guessed from words."""
    import urllib.request
    limit, found = 1e9, []
    if not re.search(r'(?i)https?://|huggingface-cli|\bhf\s+download|\bollama\s+(pull|run)', command):
        return None

    def get(address, method='GET', accept='*/*'):
        request = urllib.request.Request(address, method=method, headers={'Accept': accept, 'User-Agent': 'xroga-connect'})
        return urllib.request.urlopen(request, timeout=8)

    for address in re.findall(r'https?://[^\s"\'`<>|;)]+', command)[:6]:
        if re.match(r'https?://(localhost|127\.|\[::1\])', address):
            continue
        try:
            with get(address, 'HEAD') as head:
                size = int(head.headers.get('Content-Length') or 0)
            if size >= limit:
                found.append('%.1f GB from %s' % (size / 1e9, address.split('/')[2]))
        except Exception:
            pass
    for repo, files in re.findall(r'(?i)(?:huggingface-cli|\bhf)\s+download\s+([\w.-]+/[\w.-]+)((?:\s+(?!-)[\w./-]+\.\w+)*)', command):
        try:
            with get('https://huggingface.co/api/models/%s?blobs=true' % repo) as answer:
                listed = json.load(answer).get('siblings', [])
            wanted = files.split()
            size = sum(f.get('size') or 0 for f in listed if not wanted or f.get('rfilename') in wanted)
            if size >= limit:
                found.append('%.1f GB of model files from Hugging Face (%s)' % (size / 1e9, repo))
        except Exception:
            pass
    for name, tag in re.findall(r'(?i)\bollama\s+(?:pull|run)\s+([\w.-]+(?:/[\w.-]+)?)(?::([\w.-]+))?', command):
        try:
            tag = tag or 'latest'
            try:
                have = subprocess.run(['ollama', 'list'], capture_output=True, text=True, timeout=10).stdout
            except OSError:
                have = ''
            if re.search(r'(?m)^%s\s' % re.escape('%s:%s' % (name, tag)), have):
                continue
            full = name if '/' in name else 'library/' + name
            with get('https://registry.ollama.ai/v2/%s/manifests/%s' % (full, tag), accept='application/vnd.docker.distribution.manifest.v2+json') as answer:
                size = sum(layer.get('size') or 0 for layer in json.load(answer).get('layers', []))
            if size >= limit:
                found.append('%.1f GB of model files from Ollama (%s)' % (size / 1e9, name))
        except Exception:
            pass
    return ' and '.join(found) or None


def needs_approval(op, a):
    mode = STATE['mode']
    if mode == 'full':
        return False
    if op == 'see' and a.get('path'):
        return False  # reading a file, like read
    if op == 'undo':
        return not a.get('list') and mode == 'ask'
    if op in ('write', 'edit', 'move', 'copy', 'unzip') and autostart(a.get('path') if op in ('write', 'edit') else a.get('to')):
        return True
    if op == 'table':
        return a.get('row') is not None
    if op in ('write', 'edit', 'mkdir', 'move', 'copy', 'zip', 'unzip'):
        return mode == 'ask'
    if op == 'share':
        # Offering a file to the network is sending it out.
        return not a.get('off') and mode != 'full'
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


def walk(root, limit, state=None, hidden=True):
    """The person's own folders first; hidden and program-data folders after them. state['cut'] says whether the walk
    ended before everything was seen."""
    seen, until = 0, time.time() + 120
    for folder, folders, files in os.walk(root, onerror=lambda e: None):
        names = folders + files
        folders[:] = [n for n in folders if n not in ('node_modules', '.git', '.Trash', 'proc', 'sys', 'dev')
                      and not SECRET_PATHS.search(os.path.join(folder, n))]
        if not hidden:
            folders[:] = [n for n in folders if not n.startswith('.') and not (MAC and n == 'Library')]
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


def patterns(name):
    """The name asked for as lower case patterns: a plain word means anything with that word in it, {a,b} means either."""
    name = str(name or '*').lower()
    if not re.search(r'[*?{\[]', name):
        return ['*' + name + '*']
    names = [name]
    while True:
        at = next((i for i, n in enumerate(names) if re.search(r'\{[^{}]*\}', n)), None)
        if at is None:
            return names
        found = re.search(r'\{([^{}]*)\}', names[at])
        names[at:at + 1] = [names[at][:found.start()] + part + names[at][found.end():] for part in found[1].split(',')]


def places(root, names, everywhere, found, state):
    """Where people keep things first; the rest of the folder only when nothing was found there, and hidden and program
    folders only when all was asked for or the search began inside one place."""
    likely = []
    if not everywhere:
        named = ('Desktop', 'Documents', 'Downloads', 'Pictures', 'Movies' if MAC else 'Videos', 'Music')
        try:
            with open(os.path.join(HOME, '.config/user-dirs.dirs'), encoding='utf-8') as lines:
                named += tuple(line.split('"')[1].replace('$HOME/', '') for line in lines if line.startswith('XDG_') and '"' in line)
        except (OSError, IndexError):
            pass
        inside = os.path.join(root, '')
        likely = [p for p in dict.fromkeys(os.path.realpath(os.path.join(HOME, n)) for n in named) if p != os.path.realpath(HOME) and p.startswith(inside) and os.path.isdir(p)]
    if likely and MAC and names != ['*']:
        # Spotlight already knows every name.
        for n in names:
            for path in sh(['mdfind', '-onlyin', root, 'kMDItemFSName == "%s"cd' % n.replace('\\', '').replace('"', '')], 6).splitlines()[:200]:
                if os.path.lexists(path) and not SECRET_PATHS.search(path) and not SECRET_PATHS.search(os.path.realpath(path)):
                    yield path
        if found:
            state['looked'] = 'what Spotlight has listed'
            return
    seen = set()
    for place in likely:
        for path in walk(place, 2000000, state):
            seen.add(path)
            yield path
    if found:
        state['looked'] = 'the Desktop, Documents, Downloads, picture, video and music folders'
        return
    for path in walk(root, 2000000, state, hidden=not likely):
        if path not in seen:
            yield path
    if likely:
        state['looked'] = root + ' without hidden and program folders'


def opened_lately():
    """What the person opened, by path, from the list the desktop keeps (Linux)."""
    when = {}
    try:
        for mark in ElementTree.parse(os.path.join(os.environ.get('XDG_DATA_HOME') or os.path.join(HOME, '.local/share'), 'recently-used.xbel')).getroot().iter('bookmark'):
            link = mark.get('href') or ''
            if link.startswith('file://'):
                when[urllib.parse.unquote(link[7:])] = (mark.get('visited') or mark.get('modified') or '')[:16].replace('T', ' ')
    except (OSError, ElementTree.ParseError):
        pass
    return when


def plain_files(root, limit):
    for path in walk(root, limit):
        if os.path.isfile(path) and not os.path.islink(path):
            yield path


# Run by a separate Python before the command: the kernel then holds it to these rules for good (no root, no install).
# Landlock: read and run the system folders, write only in box. seccomp: without network no sockets at all; with it,
# only internet ones (so no desktop or D-Bus sockets), and no io_uring, which could open them another way.
LOCKDOWN = r'''
import ctypes, os, platform, struct, sys
box, network, command = sys.argv[1], sys.argv[2] == '1', sys.argv[3]
libc = ctypes.CDLL(None, use_errno=True)
def fail(what):
    sys.exit('This computer cannot make a sandbox (%s), so nothing was run. Installing the package "bubblewrap" also works.' % what)
abi = libc.syscall(444, None, 0, 1)
if abi < 3: fail('its Linux is older than 6.2')
arch = {'x86_64': (0xC000003E, 41, 425), 'aarch64': (0xC00000B7, 198, 425)}.get(platform.machine())
if not arch: fail('unknown processor')
READ, WRITE_ALL = 1 | 4 | 8, (1 << 15) - 1
attr = ctypes.c_uint64(WRITE_ALL)
rules = libc.syscall(444, ctypes.byref(attr), 8, 0)
if rules < 0: fail('Landlock is off')
def allow(path, access):
    try: fd = os.open(path, os.O_PATH)
    except OSError: return
    if not os.path.isdir(path): access &= 1 | 2 | 4 | (1 << 14)
    if libc.syscall(445, rules, 1, ctypes.create_string_buffer(struct.pack('=Qi', access, fd)), 0): fail('a rule was refused')
    os.close(fd)
for path in ('/usr', '/bin', '/sbin', '/lib', '/lib32', '/lib64', '/etc', '/opt') + (('/run/systemd/resolve',) if network else ()):
    allow(path, READ)
allow('/dev/null', 2 | 4 | (1 << 14)); allow('/dev/urandom', 4)
allow(box, WRITE_ALL)
if libc.prctl(38, 1, 0, 0, 0): fail('no_new_privs')
if libc.syscall(446, rules, 0): fail('the rules could not be applied')
audit, socket, uring = arch
def op(code, jt, jf, k): return struct.pack('=HBBI', code, jt, jf, k)
LOAD, EQ, GE, RET, ALLOW, DENY = 0x20, 0x15, 0x35, 0x06, 0x7FFF0000, 0x00050001
program = [op(LOAD, 0, 0, 4), op(EQ, 1, 0, audit), op(RET, 0, 0, DENY),
           op(LOAD, 0, 0, 0), op(GE, 0, 1, 0x40000000), op(RET, 0, 0, DENY), op(EQ, 0, 1, uring), op(RET, 0, 0, DENY)]
if network:
    program += [op(EQ, 0, 4, socket), op(LOAD, 0, 0, 16), op(EQ, 1, 0, 1), op(RET, 0, 0, ALLOW), op(RET, 0, 0, DENY)]
else:
    program += [op(EQ, 0, 1, socket), op(RET, 0, 0, DENY)]
program += [op(RET, 0, 0, ALLOW)]
code = ctypes.create_string_buffer(b''.join(program))
class Filter(ctypes.Structure): _fields_ = [('length', ctypes.c_ushort), ('code', ctypes.c_void_p)]
if libc.prctl(22, 2, ctypes.byref(Filter(len(program), ctypes.cast(code, ctypes.c_void_p))), 0, 0): fail('seccomp is off')
os.chdir(box)
os.execv('/bin/bash', ['bash', '-c', command])
'''


def sandboxed(command, box, network):
    """Nothing is allowed except reading the system's own programs and writing inside box: no personal files, no
    desktop services, no other apps, and no network unless asked for. Never run without the sandbox instead."""
    if MAC:
        where = json.dumps(box)
        rules = ['(version 1)(deny default)(allow process-fork)(allow sysctl-read)(allow signal (target same-sandbox))',
                 '(allow process-exec (subpath "/bin") (subpath "/usr") (subpath "/Library/Developer") (subpath %s))' % where,
                 '(deny process-exec (literal "/usr/bin/open") (literal "/usr/bin/osascript") (literal "/bin/launchctl") (literal "/usr/bin/security"))',
                 '(allow file-read-metadata)(allow file-read* (literal "/") (subpath "/bin") (subpath "/sbin") (subpath "/usr") (subpath "/System")'
                 ' (subpath "/Library") (subpath "/private/etc") (subpath "/private/var/db") (subpath "/private/var/select") (subpath "/dev") (subpath %s))' % where,
                 '(deny file-read* (subpath "/Library/Keychains"))',
                 '(allow file-write* (subpath %s) (literal "/dev/null") (literal "/dev/tty"))' % where]
        if network:
            # Looking up names and checking certificates (the last one is what curl asks on a Mac).
            rules.append('(allow network*)(allow system-socket)(allow mach-lookup (global-name "com.apple.dnssd.service")'
                         ' (global-name "com.apple.trustd.agent") (global-name "com.apple.TrustEvaluationAgent"))')
        return ['/usr/bin/sandbox-exec', '-p', ''.join(rules), '/bin/bash', '-c', command]
    if not shutil.which('bwrap'):
        return [sys.executable, '-I', '-c', LOCKDOWN, box, '1' if network else '0', command]
    # Only the system folders are there at all: no home folder, no /run (desktop and D-Bus sockets), no shared /tmp.
    line = ['bwrap', '--unshare-all', '--new-session', '--die-with-parent', '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp']
    for path in ('/usr', '/bin', '/sbin', '/lib', '/lib32', '/lib64', '/etc', '/opt') + (('/run/systemd/resolve',) if network else ()):
        line += ['--ro-bind-try', path, path]
    line += ['--bind', box, box, '--chdir', box]
    return line + (['--share-net'] if network else []) + ['bash', '-c', command]


def working(job):
    """Whether a command that says nothing is using the processor (see Test-Working in windows.ps1)."""
    now = time.time()
    if now - job.get('work_at', 0) >= 2:
        used = 0.0
        for line in subprocess.run(['ps', '-axo', 'pgid=,time='], capture_output=True, text=True, timeout=20).stdout.splitlines():
            group, _, spent = line.strip().partition(' ')
            if group == str(job['process'].pid):
                days, _, clock = spent.strip().rpartition('-')
                used += int(days or 0) * 86400 + sum(float(part) * 60 ** at for at, part in enumerate(reversed(clock.split(':'))))
        # Whole seconds on Linux, so a change stands for the 10 seconds after it.
        if 'work' in job and used > job['work']:
            job['worked'] = now
        job['work'], job['work_at'] = used, now
    return now - job.get('worked', 0) < 10


def standing(job):
    """A server that has started and waits for visitors (see Get-Standing in windows.ps1)."""
    now = time.time()
    if now - job.get('stands_at', 0) >= 3 and shutil.which('lsof' if sys.platform == 'darwin' else 'ss'):
        job['stands_at'], group = now, str(job['process'].pid)
        ids = {line.split()[0] for line in subprocess.run(['ps', '-axo', 'pid=,pgid='], capture_output=True, text=True, timeout=20).stdout.splitlines() if line.split()[1:] == [group]}
        if sys.platform == 'darwin':
            out = subprocess.run(['lsof', '-nP', '-iTCP', '-sTCP:LISTEN', '-a', '-p', ','.join(sorted(ids))], capture_output=True, text=True, timeout=20).stdout
            ports = set(re.findall(r':(\d+) \(LISTEN\)', out))
        else:
            out = subprocess.run(['ss', '-Hltnp'], capture_output=True, text=True, timeout=20).stdout
            ports = {line.split()[3].rpartition(':')[2] for line in out.splitlines() if ids & set(re.findall(r'pid=(\d+)', line))}
        job['stands'] = 'is listening on port ' + ', '.join(sorted(ports)) if ports else None
    return job.get('stands')


def left_open(job):
    """The programs a finished command left open. Its shell waits as long as they hold the output it reads (see Get-LeftOpen
    in windows.ps1): nothing the shell started itself is alive, a program further down is, and nothing was said for 5 seconds."""
    now, said = time.time(), os.path.getsize(job['out']) + os.path.getsize(job['err'])
    if job.get('said') != said:
        job['said'], job['quiet'] = said, now
        return None
    if now - job['quiet'] < 5:
        return None
    job['quiet'] = now
    shell, rows = job['process'].pid, []
    for line in subprocess.run(['ps', '-axo', 'pid=,ppid=,pgid=,time=,comm='], capture_output=True, text=True, timeout=20).stdout.splitlines():
        part = line.split(None, 4)
        if len(part) == 5 and part[2] == str(shell):
            rows.append((int(part[0]), int(part[1]), part[3], os.path.basename(part[4])))
    busy = [row[2] for row in rows if row[0] == shell]
    if job.get('busy') != busy:
        job['busy'] = busy
        return None
    if any(parent == shell and name not in ('tail', 'head', 'grep', 'tee', 'cat', 'sort', 'sed', 'awk') for _, parent, _, name in rows):
        return None
    alive = {row[0] for row in rows}
    return sorted({name for pid, parent, _, name in rows if pid != shell and parent not in alive}) or None


def behind(job):
    """The programs a command that has ended started and that are still running."""
    if job.get('boxed') or job.get('clean'):
        return []
    names = []
    for line in subprocess.run(['ps', '-axo', 'pgid=,stat=,comm='], capture_output=True, text=True, timeout=20).stdout.splitlines():
        part = line.split(None, 2)
        if len(part) == 3 and part[0] == str(job['process'].pid) and not part[1].startswith('Z'):
            names.append(os.path.basename(part[2]))
    # Once empty it stays so: later its number may belong to somebody else's programs.
    job['clean'] = not names
    return ['%s (%d)' % (name, names.count(name)) if names.count(name) > 1 else name for name in sorted(set(names))]


def read_job(job):
    text = b''
    for name in (job['out'], job['err']):
        with open(name, 'rb') as stream:
            stream.seek(max(0, os.path.getsize(name) - 40000))
            text += stream.read()
    code = job['process'].poll()
    said = text.decode('utf-8', 'replace')
    if code is None and not job.get('boxed'):
        job['left'] = job.get('left') or left_open(job)
        if job['left']:
            return {'id': job['id'], 'running': False, 'exitCode': None, 'leftOpen': job['left'], 'output': hide(said),
                    'note': 'The command itself has finished. %s, which it opened, is still open and keeps its last output back: check the result itself (the file it made). An open program is not unfinished work; if it is an installer still working, wait {process, gone:true}.' % ', '.join(job['left'])}
    answer = {'id': job['id'], 'running': code is None, 'exitCode': code, 'output': hide(said)}
    if code is None:
        answer['working'] = working(job)
        stands = not answer['working'] and standing(job)
        if stands:
            answer['stands'] = stands
        if answer['working']:
            if not job.get('back'):
                # A long job steps behind what the person does; on a computer nobody else uses it runs as fast as before.
                job['back'] = True
                with contextlib.suppress(OSError):
                    os.setpriority(os.PRIO_PGRP, job['process'].pid, 5)
            if time.time() - job.get('room_at', 0) >= 2:
                job['room_at'], job['tight'] = time.time(), tight(memory())
            if job.get('tight'):
                answer['tight'] = job['tight']
    notes = []
    if code and not job.get('stopped') and (code in (137, -9) or re.search(r'(?i)out of memory|MemoryError|bad_alloc|cannot allocate memory|malloc of size \d+ failed', said)):
        notes.append('Memory may have run out: %d of %d MB are free now. Do the same work with less of it held at once (smaller pieces, tiles or fewer workers), and the finished result at full quality.' % memory()[:2])
    if not job.get('boxed'):
        with contextlib.suppress(Exception):
            notes.append(server_note(job, said))
    if code and not job.get('stopped'):
        # A test that failed left its server and its hidden browser running, three times over (live run 2026-12-24).
        with contextlib.suppress(Exception):
            left = behind(job)
            if left:
                notes.append('It ended with an error and left running what it had started: %s. If nothing needs them, end them with kill {id:%d} beside your next step.' % (', '.join(left), job['id']))
    why = job.get('boxed') and sandbox_why(said, job.get('network'))
    notes = [note for note in notes + [why] if note]
    if notes:
        answer['note'] = ' '.join(notes)
    return answer


def sandbox_why(text, network):
    """What a sandbox refused reads like any other error, so it is said what it was and what to do next (idea: Fence's monitor)."""
    if not network and re.search(r'(?i)could not resolve|name resolution|network is unreachable|nodename nor servname|temporary failure in name', text):
        return 'The sandbox had no internet. If this needs it, run it again with network:true.'
    if re.search(r'(?i)permission denied|operation not permitted|read-only file system', text):
        return 'The sandbox sees only its own folder. Pass the files it needs in files:[paths], write results into that folder, then copy them out.'
    if re.search(r'(?i)command not found|: not found$', text, re.M):
        return 'Programs installed only for this person are not visible in the sandbox. Pass the program in files, or run without the sandbox if you trust the command.'
    return None


FILM = ('.mp4', '.mov', '.mkv', '.webm', '.avi', '.wav', '.mp3', '.m4a', '.flac', '.aac', '.ogg')
MODEL = ('.blend', '.glb', '.gltf', '.obj', '.stl', '.fbx', '.ply', '.usd', '.usda', '.usdc', '.usdz')
OFFICE = ('.xlsx', '.xlsm', '.docx', '.pptx')


def new_results(job, folders):
    """The 3D, video, sound and Office files a command has saved and that were not measured yet, newest first (see Get-NewResults in windows.ps1)."""
    found, now = {}, time.time()
    for folder in folders or []:
        try:
            top = safe(str(folder))
            places = [top] + ([] if top in (HOME, '/') else [e.path for e in os.scandir(top) if e.is_dir()][:40])
        except (OSError, ValueError):
            continue
        for place in places:
            try:
                for e in os.scandir(place):
                    if e.name.lower().endswith(FILM + MODEL + OFFICE) and not e.name.startswith('~$') and e.is_file():
                        at = e.stat()
                        # Nothing here says whether a program still writes to it, so it has to have been left alone for a moment.
                        if at.st_size and at.st_mtime >= job['since'] - 1 and now - at.st_mtime >= 1.5 and STATE['measured'].get(e.path) != at.st_mtime:
                            found[e.path] = at.st_mtime
            except OSError:
                continue

    def twin(path):   # the same model saved in other forms as well is measured once, in its own
        scene = os.path.splitext(path)[0] + '.blend'
        return scene != path and not path.lower().endswith(OFFICE) and os.path.exists(scene) and os.path.getmtime(scene) >= job['since'] - 1
    return sorted(((p, at) for p, at in found.items() if not twin(p)), key=lambda x: -x[1])


def checker(name):
    import urllib.request
    path = os.path.join(WORK, name)
    if not os.path.exists(path):
        with urllib.request.urlopen(ORIGINS[0] + '/connect/' + name, timeout=8) as reply:
            body = reply.read()
        with open(path, 'wb') as out:
            out.write(body)
    return path


def measure(job, folders):
    """Measures what a command saved, with Xroga's own checkers. They only read."""
    for path, at in new_results(job, folders):
        STATE['measured'][path] = at
        try:
            if path.lower().endswith(OFFICE):
                line = [sys.executable, checker('officecheck.py'), path]
            elif path.lower().endswith(FILM):
                if not shutil.which('ffprobe'):
                    continue
                line = [sys.executable, checker('mediacheck.py'), path]
            else:
                named = re.search(r'''(/[^'"\n]*?/[Bb]lender)(?=['"\s]|$)''', job.get('command') or '')
                blender = next((b for b in (named and named.group(1), shutil.which('blender'), '/Applications/Blender.app/Contents/MacOS/Blender', '/snap/bin/blender') if b and os.path.isfile(b)), None)
                if not blender:
                    continue
                # A scene file may carry scripts of its own: they are never run here.
                line = [blender, '--background', '--factory-startup', '--disable-autoexec']
                line += [path, '--python', checker('scenecheck.py')] if path.lower().endswith('.blend') else ['--python', checker('scenecheck.py'), '--', path]
        except OSError:
            continue
        STATE['next'] += 1
        number = STATE['next']
        check = {'id': number, 'out': os.path.join(WORK, '%d.out' % number), 'err': os.path.join(WORK, '%d.err' % number), 'command': 'measure ' + os.path.basename(path)}
        with open(check['out'], 'wb') as out, open(check['err'], 'wb') as err:
            check['process'] = subprocess.Popen(line, cwd=WORK, stdin=subprocess.DEVNULL, stdout=out, stderr=err, start_new_session=True)
        STATE['jobs'][number] = check
        return {'id': number, 'path': path, 'running': True, 'output': ''}
    return {'none': True}


def find_in_output(job, words):
    """Every line of a long log that carries the words, not only its end (idea: RunSeal keeps the whole output)."""
    lines, total, number, wanted = [], 0, 0, words.lower()
    for name in (job['out'], job['err']):
        with open(name, encoding='utf-8', errors='replace') as stream:
            for line in stream:
                number += 1
                if wanted in line.lower():
                    total += 1
                    if len(lines) < 100:
                        lines.append(hide('%d: %s' % (number, line.rstrip()[:300])))
    return {'id': job['id'], 'running': job['process'].poll() is None, 'matches': total, 'lines': lines}


def wait_job(job, milliseconds):
    try:
        job['process'].wait(max(0, min(25000, int(milliseconds))) / 1000)
    except subprocess.TimeoutExpired:
        pass


def stop_tree(job):
    job['stopped'] = True
    if job['process'].poll() is None:
        try:
            os.killpg(job['process'].pid, signal.SIGKILL)
        except OSError:
            pass
        job['process'].wait()
    elif behind(job):
        # What it started and left behind when it ended by itself. While one of them lives, the group's number is not given out again.
        with contextlib.suppress(OSError):
            os.killpg(job['process'].pid, signal.SIGKILL)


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
            return {'text': hide(got)}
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


def group_room():
    """In a container or a limited session this much is ours, whatever the whole computer has. Free and most, in MB."""
    try:
        with open('/proc/self/cgroup') as lines:
            at = next(line[3:].strip() for line in lines if line.startswith('0::'))
        best = None
        while True:
            folder = '/sys/fs/cgroup' + at
            if os.path.exists(folder + '/memory.max'):
                most, used, kept = open(folder + '/memory.max').read().strip(), int(open(folder + '/memory.current').read()), 0
                for line in open(folder + '/memory.stat'):
                    if line.startswith('inactive_file '):
                        kept = int(line.split()[1])
                if most != 'max' and (not best or int(most) >> 20 < best[1]):
                    best = max(0, int(most) - used + kept) >> 20, int(most) >> 20
            if at in ('/', ''):
                return best
            at = os.path.dirname(at)
    except (OSError, ValueError, StopIteration):
        return None


def memory():
    """Free and whole memory in MB, and whether the system itself says it is short of it."""
    free = whole = 0
    short = False
    if MAC:
        whole = int(sh(['sysctl', '-n', 'hw.memsize']) or 0) >> 20
        said = sh(['vm_stat'])
        page = int((re.search(r'page size of (\d+)', said) or [0, 4096])[1])
        free = sum(int(n) for n in re.findall(r'Pages (?:free|inactive|speculative|purgeable):\s+(\d+)', said)) * page >> 20
        short = sh(['sysctl', '-n', 'kern.memorystatus_vm_pressure_level']) in ('2', '4')
    else:
        try:
            with open('/proc/meminfo') as lines:
                rows = dict(line.split(':', 1) for line in lines)
            free, whole = (int(rows[name].split()[0]) >> 10 for name in ('MemAvailable', 'MemTotal'))
        except (OSError, KeyError, ValueError):
            pass
        room = group_room()
        if room and room[1] < whole:
            free, whole = min(free, room[0]), room[1]
    return free, whole, short or bool(whole and free * 10 < whole)


def tight(room):
    free, whole, short = room
    return 'Memory is nearly full: %d of %d MB free. Start nothing heavy beside this; do the rest in smaller pieces, with the finished result at full quality.' % (free, whole) if short else None


def right_now():
    """What is free at this moment, beside what the computer has (see Get-Now in windows.ps1)."""
    now = {}
    free, whole, _ = memory()
    if whole:
        now['freeMemoryMB'] = free
    try:
        now['processorPercent'] = min(100, round(100 * os.getloadavg()[0] / (os.cpu_count() or 1)))
    except (OSError, AttributeError):
        pass
    charge = None
    if MAC:
        said = sh(['pmset', '-g', 'batt'])
        charge = "'Battery Power'" in said and re.search(r'(\d+)%', said)
        charge = charge and charge[1]
    else:
        for at in ('/sys/class/power_supply/BAT0', '/sys/class/power_supply/BAT1'):
            try:
                with open(at + '/status') as status, open(at + '/capacity') as capacity:
                    if status.read().strip() == 'Discharging':
                        charge = capacity.read().strip()
                        break
            except OSError:
                pass
    if charge:
        now['onBatteryPercent'] = int(charge)
    return now


def folder_of(pid):
    if not MAC:
        try:
            return os.readlink('/proc/%d/cwd' % pid)
        except OSError:
            return ''
    return next((line[1:] for line in sh(['lsof', '-a', '-p', str(pid), '-d', 'cwd', '-Fn']).splitlines() if line.startswith('n')), '')


def servers(folder=None, ports=None):
    """The programs waiting for visitors that work in a folder or hold one of the ports, and whose they are (see Get-Servers in windows.ps1)."""
    found = {}
    if shutil.which('ss') and not MAC:
        for line in sh(['ss', '-Hltnp']).splitlines():
            for pid in re.findall(r'pid=(\d+)', line):
                found.setdefault(int(pid), set()).add(int(line.split()[3].rpartition(':')[2]))
    elif shutil.which('lsof'):
        pid = 0
        for line in sh(['lsof', '-nP', '-iTCP', '-sTCP:LISTEN', '-Fpn']).splitlines():
            if line[0] == 'p':
                pid = int(line[1:])
            elif line[0] == 'n':
                found.setdefault(pid, set()).add(int(line.rpartition(':')[2]))
    mine = {str(job['process'].pid): number for number, job in STATE['jobs'].items() if job['process'].poll() is None}
    out = []
    for pid, held in sorted(found.items()):
        if ports and not held & set(ports):
            continue
        if folder:
            at = folder_of(pid)
            # A server of the whole project also serves a folder inside it; one of the home folder or the system says nothing.
            if at in ('', '/', HOME) or not (folder + '/').startswith(at.rstrip('/') + '/'):
                continue
        row = sh(['ps', '-o', 'pgid=,lstart=,comm=', '-p', str(pid)]).split(None, 6)
        if len(row) == 7:
            out.append({'ports': sorted(held), 'id': pid, 'name': os.path.basename(row[6]), 'command': mine.get(row[0]), 'group': row[0], 'since': ' '.join(row[2:5])})
    return out


def told_server(one):
    return '%s on port %s (process %d, since %s, %s)' % (one['name'], ', '.join(map(str, one['ports'])), one['id'], one['since'],
        'started by your command %d' % one['command'] if one['command'] else "not started by this connection, so it may be the person's")


def server_note(job, text):
    """Said once for each command: another server of the same project, or who holds the port it asked for."""
    own = str(job['process'].pid)
    if not job.get('port_told') and re.search(r'(?i)EADDRINUSE|address (is )?already in use|port \d+ is (already )?(in use|used|taken|allocated)', text):
        job['port_told'] = True
        ports = {int(n) for n in re.findall(r'(?i)(?:EADDRINUSE[^\r\n]*?:|\bport[ :]+|address already in use[^\r\n]*?:)(\d{2,5})\b', text)}
        held = [one for one in servers(ports=ports) if one['group'] != own] if ports else []
        if held:
            return 'The port is held by %s. If it already serves this project, use it; otherwise take another port. Never end one that is not yours.' % '; '.join(map(told_server, held))
    if not job.get('twin_told') and str(job.get('stands') or '').startswith('is listening'):
        job['twin_told'] = True
        at = next((folder for folder in (folder_of(pid) for pid in group_ids(own)) if folder not in ('', '/', HOME)), '')
        others = [one for one in servers(at) if one['group'] != own] if at else []
        if others:
            return 'This project is served already by %s. Two servers of one project cost its memory twice: when they do the same work, go on with one and kill the one of yours that is not needed.' % '; '.join(map(told_server, others))
    return None


def group_ids(group):
    return [int(line.split()[0]) for line in sh(['ps', '-axo', 'pid=,pgid=']).splitlines() if line.split()[1:] == [group]]


HARDWARE = {}


def hardware():
    # Cannot change while this runs, and takes seconds to read on a Mac: read once.
    if not HARDWARE:
        HARDWARE.update(read_hardware())
    return HARDWARE


def read_hardware():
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
    about = {'cpu': cpu or platform.processor() or platform.machine(), 'cores': cores, 'ramGB': ram, 'gpus': gpus}
    fast = fast_cores()
    if fast and fast < cores:
        about['fastCores'] = fast
    return about


def fast_cores():
    """How many of the cores are the fast kind, where a processor mixes two; otherwise 0."""
    if MAC:
        said = sh(['sysctl', '-n', 'hw.perflevel0.logicalcpu', 'hw.perflevel1.logicalcpu']).split()
        return int(said[0]) if len(said) == 2 and all(n.isdigit() for n in said) else 0
    try:
        with open('/sys/devices/cpu_core/cpus') as kinds:
            return sum(int(b or a) - int(a) + 1 for a, _, b in (part.partition('-') for part in kinds.read().strip().split(',')))
    except (OSError, ValueError):
        return 0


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
        if on_wayland():
            add('Click and type in every program', False, 'Wayland desktop', 'Sign out and choose the X11 (Xorg) session; on Wayland only older programs take clicks and keys')
        pm = [t for t in ('apt', 'dnf', 'pacman', 'zypper', 'apk') if shutil.which(t)]
        add('Package manager', bool(pm), ', '.join(pm) or 'none found')
        av = [t for t in ('clamscan', 'rkhunter', 'chkrootkit') if shutil.which(t)]
        add('Malware scanners', bool(av), ', '.join(av) or 'none installed', 'Optional: install ClamAV')
    free = shutil.disk_usage(HOME).free / 2**30
    add('Free space', free > 2, '%.1f GB free' % free, 'Free up space')
    problems = [c for c in out if not c['ok'] and c['fix']]
    return {'checks': out, 'problems': len(problems), 'summary': '%d thing(s) to fix before everything works' % len(problems) if problems else 'everything the helper needs is present'}


def picture_file(source):
    """A picture file, made small enough to look at. The file itself is only read."""
    import base64
    if not os.path.isfile(source):
        raise ValueError('There is no file at %s.' % source)
    folder = tempfile.mkdtemp(prefix='xroga-see-')
    path = os.path.join(folder, 'picture.jpg')
    try:
        if MAC:
            sh(['sips', '-Z', '1400', '-s', 'format', 'jpeg', source, '--out', path], 30)
        else:
            try:
                from PIL import Image
                with Image.open(source) as full:
                    full.thumbnail((1400, 1000))
                    seen = full.convert('RGBA')
                    flat = Image.new('RGB', seen.size, 'white')
                    flat.paste(seen, mask=seen.split()[3])
                    flat.save(path, 'JPEG', quality=80)
            except Exception:
                for line in (['magick', source + '[0]'], ['convert', source + '[0]']):
                    if not os.path.exists(path) and shutil.which(line[0]):
                        sh(line + ['-background', 'white', '-flatten', '-resize', '1400x1000>', path], 30)
                if not os.path.exists(path) and shutil.which('ffmpeg'):
                    sh(['ffmpeg', '-y', '-i', source, '-frames:v', '1', '-vf', 'scale=1400:1000:force_original_aspect_ratio=decrease', path], 30)
        if not os.path.exists(path) and source.lower().endswith(('.jpg', '.jpeg')) and os.path.getsize(source) < 2_000_000:
            path = source
        if not os.path.exists(path):
            raise ValueError('This picture could not be opened here. Convert it to png or jpg first' + ('.' if MAC else ', or install python3-pil or imagemagick.'))
        data = open(path, 'rb').read()
        return {'path': source, 'image': 'data:image/jpeg;base64,' + base64.b64encode(data).decode()}
    finally:
        shutil.rmtree(folder, ignore_errors=True)


def picture(number=0):
    """A picture of the screen, taken once it has stopped changing when an action was just made."""
    shot = one_picture(number)
    if STATE.get('sent') and time.time() - STATE['sent'] < 4:
        until = time.time() + 3
        while time.time() < until:
            time.sleep(0.25)
            again = one_picture(number)
            settled = again['image'] == shot['image']
            shot = again
            if settled:
                break
    return shot


def one_picture(number=0):
    import base64
    path = os.path.join(tempfile.mkdtemp(prefix='xroga-see-'), 'screen.jpg')
    try:
        if MAC:
            # One screen of several, counted as screencapture counts them: 1 is the main one.
            screens = mac_ask({'do': 'screens'})['screens']
            if number < 0 or number > len(screens):
                raise ValueError('There are %d screen(s). Give screen 1 to %d.' % (len(screens), len(screens)))
            screen_at = screens[(number or 1) - 1]
            SCALE['left'], SCALE['top'] = screen_at['x'], screen_at['y']
            sh(['screencapture', '-x', '-t', 'jpg'] + (['-D', str(number)] if number else []) + [path], 15)
            if os.path.exists(path):
                sh(['sips', '-Z', '1600', path], 15)
                wide = re.search(r'pixelWidth: (\d+)', sh(['sips', '-g', 'pixelWidth', path], 15))
                if wide: SCALE['x'] = screen_at['width'] / int(wide[1])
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
        try:
            return {'apps': [n.strip() for n in text.split(',') if n.strip()], 'windows': [{'title': t} for t in mac_ask({'do': 'windows'})['titles']]}
        except ValueError:
            return {'apps': [n.strip() for n in text.split(',') if n.strip()]}
    try:
        return {'windows': [{'title': title} for title, _ in linux_windows('')]}
    except Exception:
        pass
    if shutil.which('wmctrl'):
        return {'windows': sh(['wmctrl', '-l']).splitlines()[:100]}
    return {'windows': [], 'note': 'wmctrl is not installed, so open windows cannot be listed. Install wmctrl.'}


# Keys arrive the way the Windows helper takes them (^s, %{F4}, {ENTER}), so the model writes them one way everywhere.
KEY_NAMES = {'enter': 'Return', 'return': 'Return', 'tab': 'Tab', 'esc': 'Escape', 'escape': 'Escape', 'backspace': 'BackSpace', 'bs': 'BackSpace', 'bksp': 'BackSpace', 'delete': 'Delete', 'del': 'Delete',
             'up': 'Up', 'down': 'Down', 'left': 'Left', 'right': 'Right', 'home': 'Home', 'end': 'End', 'pgup': 'Prior', 'pageup': 'Prior', 'pgdn': 'Next', 'pagedown': 'Next', 'insert': 'Insert', 'space': 'space'}
MEDIA_KEYS = {'volumeup': 'XF86AudioRaiseVolume', 'volumedown': 'XF86AudioLowerVolume', 'mute': 'XF86AudioMute', 'play': 'XF86AudioPlay', 'next': 'XF86AudioNext', 'prev': 'XF86AudioPrev'}
KEY_NAMES.update(MEDIA_KEYS)
KEY_NAMES.update({'f%d' % n: 'F%d' % n for n in range(1, 17)})
MAC_CODES = {'Return': 36, 'Tab': 48, 'Escape': 53, 'BackSpace': 51, 'Delete': 117, 'Up': 126, 'Down': 125, 'Left': 123, 'Right': 124, 'Home': 115, 'End': 119, 'Prior': 116, 'Next': 121, 'Insert': 114, 'space': 49,
             'F1': 122, 'F2': 120, 'F3': 99, 'F4': 118, 'F5': 96, 'F6': 97, 'F7': 98, 'F8': 100, 'F9': 101, 'F10': 109, 'F11': 103, 'F12': 111, 'F13': 105, 'F14': 107, 'F15': 113, 'F16': 106}
HELD = {'ctrl': 'ctrl', 'control': 'ctrl', 'alt': 'alt', 'option': 'alt', 'shift': 'shift', 'cmd': 'super', 'command': 'super', 'super': 'super', 'win': 'super', 'meta': 'super'}
SCALE = {'x': 1.0, 'left': 0, 'top': 0}   # screen points for one pixel of the last picture, and where that screen starts


def key_list(text):
    """[(held keys, key name or character)] from "^s", "%{F4}", "{TAB 3}", "+(ab)" or "ctrl+s"."""
    text = str(text)
    plain = text.split('+')
    if len(plain) > 1 and all(part.lower() in HELD for part in plain[:-1]) and plain[-1]:
        last = plain[-1]
        return [([HELD[part.lower()] for part in plain[:-1]], KEY_NAMES.get(last.lower(), last.lower()))]
    out, held, group, at = [], [], [], 0
    while at < len(text):
        char = text[at]
        at += 1
        if char in '^%+':
            held.append({'^': 'ctrl', '%': 'alt', '+': 'shift'}[char])
            continue
        if char == '(':
            group, held = held, []
            continue
        if char == ')':
            group = []
            continue
        times = 1
        if char == '{':
            end = text.find('}', at + 1)
            if end < 0:
                raise ValueError('A { has no }.')
            word, at = text[at:end], end + 1
            name, _, count = word.partition(' ')
            times = int(count) if count.isdigit() else 1
            if len(name) == 1:
                key = name
            elif name.lower() in KEY_NAMES:
                key = KEY_NAMES[name.lower()]
            else:
                raise ValueError("The key '{%s}' is not known." % name)
        else:
            key = 'Return' if char == '~' else char
        out += [(group + held, key)] * min(times, 200)
        held = []
    return out


def stop_corner():
    if MAC:
        x, y = mac_ask({'do': 'pointer'})['at']
    else:
        found = re.search(r'x:(\d+) y:(\d+) ', sh(['xdotool', 'getmouselocation']) + ' ')
        x, y = (int(found[1]), int(found[2])) if found else (9, 9)
    if 0 <= x <= 1 and 0 <= y <= 1:
        raise ValueError('The mouse is in the top-left corner, which means stop. Do not use the mouse or keys again in this task; tell the person you stopped.')


def spot(a, to=''):
    """Where on the screen: a control from screen, or x,y as pixels of the last picture."""
    key = lambda name: a.get(to + name[0].upper() + name[1:]) if to else a.get(name)
    if key('id') is not None:
        control = chosen({'window': a.get('window'), 'id': key('id')})
        if MAC:
            return mac_ask({'do': 'place', 'window': a.get('window') or control['window'], 'path': control['handle']})['at']
        node = control['handle']
        box = atspi().Component.get_extents(node, atspi().CoordType.SCREEN) if node.get_component_iface() else None
        if not box or box.width <= 0 or box.x < 0 or box.y < 0:
            raise ValueError('That control is not on the screen.')
        return [box.x + box.width // 2, box.y + box.height // 2]
    x, y = key('px') if key('px') is not None else key('x'), key('py') if key('py') is not None else key('y')
    if x is None or y is None:
        point = a.get('mouse') if not to else None
        if not point:
            return None
        x, y = point
    return [int(float(x) * SCALE['x'] + SCALE['left']), int(float(y) * SCALE['x'] + SCALE['top'])]


def bring_forward(window):
    if not window:
        return
    try:
        if MAC:
            mac_ask({'do': 'front', 'window': window})
        else:
            sh(['xdotool', 'search', '--onlyvisible', '--name', re.escape(str(window)), 'windowactivate', '--sync'], 10)
    except (ValueError, subprocess.SubprocessError):
        pass


WAYLAND_NOTE = ('This is a Wayland desktop. Typing and clicking by position reach only older (X11) programs; others ignore them without an error. '
                'Check the screen afterwards. Prefer a control by id or name, files or commands. To click by position in every program, '
                'sign out and choose "Ubuntu on Xorg" (or your desktop on X11) at the sign-in screen.')


def on_wayland():
    return not MAC and os.environ.get('XDG_SESSION_TYPE', '').lower() == 'wayland'


def drive_input(op, a):
    done = drive_sent(op, a)
    if on_wayland():
        done['warning'] = WAYLAND_NOTE
    return done


def drive_sent(op, a):
    if not MAC and not shutil.which('xdotool'):
        raise ValueError('Clicking and typing need xdotool (works on X11). Install it, or use files and commands.')
    stop_corner()
    bring_forward(a.get('window'))
    if op == 'type' and a.get('text'):
        if MAC:
            mac_ask({'do': 'text', 'text': str(a['text'])})
        else:
            sh(['xdotool', 'type', '--delay', '5', str(a['text'])])
        return {'typed': len(str(a['text']))}
    if op == 'keys' and a.get('keys'):
        presses = key_list(a['keys'])
        if MAC and any(key in MEDIA_KEYS.values() for _, key in presses):
            raise ValueError('On a Mac change sound with run: osascript -e "set volume output volume 50" (or "set volume with output muted").')
        if MAC:
            # A Mac saves, copies and closes with Command where Windows and Linux use Control.
            mac_ask({'do': 'keys', 'keys': [[['super' if h == 'ctrl' else h for h in held], MAC_CODES.get(key, key)] for held, key in presses]})
        else:
            for held, key in presses:
                if len(key) == 1:
                    for h in held: sh(['xdotool', 'keydown', h])
                    try: sh(['xdotool', 'type', '--delay', '5', key])
                    finally:
                        for h in held: sh(['xdotool', 'keyup', h])
                else:
                    sh(['xdotool', 'key', '+'.join(held + [key])])
        return {'pressed': str(a['keys'])}
    if op in ('click', 'mouse'):
        do = str(a.get('action') or 'click')
        if do not in ('click', 'double', 'right', 'middle', 'long', 'move', 'scroll', 'drag'):
            raise ValueError('The mouse can click, double, right, middle, long, move, scroll or drag.')
        held = [HELD.get(h.lower()) for h in re.split(r'[+ ,]+', str(a.get('hold') or '')) if h]
        if None in held:
            raise ValueError('hold is ctrl, shift, alt or cmd.')
        at = spot(a)
        if at is None:
            raise ValueError('Name a control id, or x and y.')
        frame(at[0] - 24, at[1] - 24, 48, 48)
        route = []
        if do == 'drag' and a.get('path'):
            for place in a['path']:
                if not isinstance(place, list) or len(place) != 2:
                    raise ValueError('Every place in path is [x, y].')
                route.append([int(float(place[0]) * SCALE['x'] + SCALE['left']), int(float(place[1]) * SCALE['x'] + SCALE['top'])])
        to = (route[-1] if route else spot(a, 'to')) if do == 'drag' else None
        route = route or ([to] if to else [])
        if do == 'drag' and to is None:
            raise ValueError('Say where to drag to: toId, or toX and toY.')
        amount, across = int(a.get('amount') or 0), bool(a.get('across'))
        if MAC:
            mac_ask({'do': 'mouse', 'action': do, 'at': at, 'to': to, 'route': route, 'held': held, 'amount': amount, 'across': across})
        else:
            sh(['xdotool', 'mousemove', str(at[0]), str(at[1])])
            for h in held: sh(['xdotool', 'keydown', h])
            try:
                if do in ('click', 'double'): sh(['xdotool', 'click', '--repeat', '2' if do == 'double' else '1', '1'])
                elif do == 'long':
                    sh(['xdotool', 'mousedown', '1'])
                    try: time.sleep(1)
                    finally: sh(['xdotool', 'mouseup', '1'])
                elif do in ('middle', 'right'): sh(['xdotool', 'click', '2' if do == 'middle' else '3'])
                elif do == 'scroll' and amount:
                    button = ('7' if amount > 0 else '6') if across else ('4' if amount > 0 else '5')
                    sh(['xdotool', 'click', '--repeat', str(min(abs(amount), 100)), button])
                elif do == 'drag':
                    sh(['xdotool', 'mousedown', '1'])
                    try:
                        here = at
                        for there in route:
                            for step in range(1, 11):
                                sh(['xdotool', 'mousemove', str(here[0] + (there[0] - here[0]) * step // 10), str(here[1] + (there[1] - here[1]) * step // 10)])
                                time.sleep(0.02)
                            here = there
                    finally:
                        sh(['xdotool', 'mouseup', '1'])
            finally:
                for h in held: sh(['xdotool', 'keyup', h])
        return {'action': do, 'x': at[0], 'y': at[1]}
    raise ValueError('Say what to do: text to type, keys to press, or x,y to click.')


# --- Controls inside programs -------------------------------------------------------------------------------
# The same tools as on Windows (screen, click, type, table), through what each system ships for screen readers:
# AT-SPI on Linux and Accessibility (System Events) on a Mac. Ideas from xa11y and Touchpoint (MIT); written here.
CONTROLS = {}
LINUX_TYPES = {'push button': 'Button', 'button': 'Button', 'toggle button': 'Button', 'check box': 'CheckBox', 'radio button': 'RadioButton', 'menu item': 'MenuItem', 'check menu item': 'MenuItem', 'radio menu item': 'MenuItem', 'menu': 'MenuItem',
               'text': 'Edit', 'entry': 'Edit', 'password text': 'Edit', 'combo box': 'ComboBox', 'label': 'Text', 'link': 'Hyperlink', 'page tab': 'TabItem', 'list item': 'ListItem', 'table cell': 'DataItem', 'table': 'Table', 'tree table': 'Table', 'slider': 'Slider', 'spin button': 'Spinner'}
MAC_TYPES = {'AXButton': 'Button', 'AXCheckBox': 'CheckBox', 'AXRadioButton': 'RadioButton', 'AXMenuItem': 'MenuItem', 'AXMenuBarItem': 'MenuItem', 'AXTextField': 'Edit', 'AXTextArea': 'Edit', 'AXComboBox': 'ComboBox', 'AXPopUpButton': 'ComboBox',
             'AXStaticText': 'Text', 'AXLink': 'Hyperlink', 'AXRow': 'DataItem', 'AXCell': 'DataItem', 'AXTable': 'Table', 'AXOutline': 'Table', 'AXSlider': 'Slider'}

# Run by osascript. It takes one JSON command and answers with JSON. A control is named by its path of child numbers.
MAC_SCRIPT = r'''
function run(argv) {
  const cmd = JSON.parse(argv[0]);
  const se = Application('System Events');
  const get = f => { try { const v = f(); return v === undefined ? null : v; } catch (e) { return null; } };
  // Pointer and keys go through CoreGraphics and System Events, so nothing has to be installed first.
  const MODS = { super: ['command down', 0x100000], ctrl: ['control down', 0x40000], alt: ['option down', 0x80000], shift: ['shift down', 0x20000] };
  ObjC.import('CoreGraphics');
  if (cmd.do === 'screens') {
    ObjC.import('AppKit');
    const all = $.NSScreen.screens, tall = all.objectAtIndex(0).frame.size.height, screens = [];
    for (let i = 0; i < all.count; i++) { const f = all.objectAtIndex(i).frame; screens.push({ x: f.origin.x, y: tall - f.origin.y - f.size.height, width: f.size.width, height: f.size.height }); }
    return JSON.stringify({ screens });
  }
  if (cmd.do === 'idle') return JSON.stringify({ seconds: $.CGEventSourceSecondsSinceLastEventType(0, 4294967295) });
  if (cmd.do === 'pointer') { const p = $.CGEventGetLocation($.CGEventCreate($())); return JSON.stringify({ at: [p.x, p.y] }); }
  if (cmd.do === 'text') { se.keystroke(cmd.text); return '{}'; }
  if (cmd.do === 'keys') {
    for (const [held, key] of cmd.keys) {
      const using = { using: held.map(h => MODS[h][0]) };
      if (typeof key === 'number') se.keyCode(key, using); else se.keystroke(key, using);
    }
    return '{}';
  }
  if (cmd.do === 'mouse') {
    const flags = cmd.held.reduce((all, h) => all | MODS[h][1], 0);
    const post = (type, p, button, clicks) => {
      const event = $.CGEventCreateMouseEvent($(), type, $.CGPointMake(p[0], p[1]), button || 0);
      if (clicks) $.CGEventSetIntegerValueField(event, 1, clicks);
      $.CGEventSetFlags(event, flags); $.CGEventPost(0, event); delay(0.02);
    };
    post(5, cmd.at);
    if (cmd.action === 'click') { post(1, cmd.at); post(2, cmd.at); }
    if (cmd.action === 'double') { post(1, cmd.at, 0, 1); post(2, cmd.at, 0, 1); post(1, cmd.at, 0, 2); post(2, cmd.at, 0, 2); }
    if (cmd.action === 'right') { post(3, cmd.at, 1); post(4, cmd.at, 1); }
    if (cmd.action === 'long') { post(1, cmd.at); delay(1); post(2, cmd.at); }
    if (cmd.action === 'middle') { post(25, cmd.at, 2); post(26, cmd.at, 2); }
    if (cmd.action === 'scroll') {
      const lines = Math.max(-100, Math.min(100, cmd.amount));
      const event = $.CGEventCreateScrollWheelEvent2($(), 1, 2, cmd.across ? 0 : lines, cmd.across ? -lines : 0, 0);
      $.CGEventSetFlags(event, flags); $.CGEventPost(0, event);
    }
    if (cmd.action === 'drag') {
      post(1, cmd.at);
      let here = cmd.at;
      for (const there of cmd.route) {
        for (let i = 1; i <= 10; i++) post(6, [here[0] + (there[0] - here[0]) * i / 10, here[1] + (there[1] - here[1]) * i / 10]);
        here = there;
      }
      post(2, cmd.to);
    }
    return '{}';
  }
  const procs = se.applicationProcesses.whose({ backgroundOnly: false })();
  const want = String(cmd.window || '').toLowerCase();
  const found = [];
  for (const p of procs) for (const w of get(() => p.windows()) || []) {
    const title = (get(() => w.name()) || '') + ' - ' + p.name();
    if (title.toLowerCase().indexOf(want) >= 0) found.push({ p: p, w: w, title: title });
  }
  if (cmd.do === 'windows') return JSON.stringify({ titles: found.map(f => f.title) });
  if (cmd.do === 'boxes') return JSON.stringify({ boxes: found.map(f => { const p = get(() => f.w.position()), z = get(() => f.w.size()); return p && z ? { title: f.title, box: [Math.round(p[0]), Math.round(p[1]), Math.round(z[0]), Math.round(z[1])] } : null; }).filter(x => x) });
  if (cmd.do === 'move') {
    const f = found.find(f => f.title === cmd.title);
    if (f) { f.w.position = [cmd.box[0], cmd.box[1]]; f.w.size = [cmd.box[2], cmd.box[3]]; }
    return '{}';
  }
  if (!found.length) throw new Error("No open window is called '" + cmd.window + "'.");
  if (found.length > 1) throw new Error('Several windows match: ' + found.map(f => f.title).join(' | '));
  const win = found[0];
  // Electron apps (Slack, VS Code, Discord) show nothing inside until this is set; other apps ignore it.
  try {
    ObjC.import('ApplicationServices');
    $.AXUIElementSetAttributeValue($.AXUIElementCreateApplication(win.p.unixId()), $('AXManualAccessibility'), $.kCFBooleanTrue);
    if (win.w.uiElements().length < 2 || cmd.do === 'tree') delay(0.3);
  } catch (x) {}
  const at = path => path.reduce((e, i) => e.uiElements()[i], win.w);
  // A Mac gives "button" or "text" as the description of an unnamed control, and keeps a label's words in its value.
  const named = e => {
    const said = get(() => e.description());
    const words = get(() => e.role()) === 'AXStaticText' ? get(() => e.value()) : null;
    return words || get(() => e.title()) || (said !== get(() => e.roleDescription()) ? said : null) || get(() => e.name()) || '';
  };
  const describe = (e, path) => ({ path: path, role: get(() => e.role()), name: named(e),
    value: get(() => e.value()), enabled: get(() => e.enabled()) !== false });
  if (cmd.do === 'tree') {
    const out = [];
    const walk = (e, path) => {
      const kids = get(() => e.uiElements()) || [];
      for (let i = 0; i < kids.length && out.length < 600; i++) { const p = path.concat(i); out.push(describe(kids[i], p)); walk(kids[i], p); }
    };
    walk(win.w, []);
    return JSON.stringify({ title: win.title, items: out });
  }
  win.p.frontmost = true;
  if (cmd.do === 'menu') {
    const bar = win.p.menuBars[0];
    let item = bar.menuBarItems.byName(cmd.parts[0]);
    for (let i = 1; i < cmd.parts.length; i++) item = item.menus[0].menuItems.byName(cmd.parts[i]);
    item.click();
    return '{}';
  }
  const e = at(cmd.path);
  if (cmd.do === 'press') { try { e.actions.byName('AXPress').perform(); } catch (x) { e.click(); } return '{}'; }
  if (cmd.do === 'select') {
    e.focused = true;
    delay(0.2);
    e.attributes.byName('AXSelectedTextRange').value = [cmd.start + 1, cmd.start + cmd.length];
    delay(0.2);
    let selected = get(() => e.attributes.byName('AXSelectedText').value());
    if (selected !== cmd.text) {
      // The box ignored the request: go to its start and walk there with the arrow keys, holding Shift over the words.
      const keys = Application('System Events');
      win.p.frontmost = true;
      e.focused = true;
      delay(0.3);
      keys.keyCode(126, { using: 'command down' });
      for (let i = 0; i < cmd.start; i++) keys.keyCode(124);
      for (let i = 0; i < cmd.length; i++) keys.keyCode(124, { using: 'shift down' });
      delay(0.3);
      selected = get(() => e.attributes.byName('AXSelectedText').value());
    }
    return JSON.stringify({ selected });
  }
  if (cmd.do === 'set') { e.value = cmd.text; return JSON.stringify({ value: get(() => e.value()) }); }
  if (cmd.do === 'state') return JSON.stringify(describe(e, cmd.path));
  if (cmd.do === 'place') { const p = e.position(), z = e.size(); return JSON.stringify({ at: [Math.round(p[0] + z[0] / 2), Math.round(p[1] + z[1] / 2)] }); }
  if (cmd.do === 'table') {
    const rows = get(() => e.rows()) || [];
    const heads = (get(() => e.groups[0].buttons()) || []).map(b => get(() => b.title()) || get(() => b.name()) || '');
    const from = cmd.from || 0;
    const cell = c => get(() => c.value()) || get(() => c.uiElements()[0].value()) || get(() => c.name()) || '';
    if (cmd.row !== undefined) {
      const line = rows[cmd.row - 1];
      if (!line) throw new Error('The table has ' + rows.length + ' rows.');
      let at = heads.findIndex(h => h.toLowerCase() === cmd.column.toLowerCase());
      if (at < 0 && /^\d+$/.test(cmd.column)) at = Number(cmd.column) - 1;
      const target = (get(() => line.uiElements()) || [])[at];
      if (!target) throw new Error("No column '" + cmd.column + "'. Columns: " + heads.join(', '));
      // The text box may be the cell itself or inside it.
      const boxes = (get(() => target.uiElements()) || []).concat([target]);
      const box = boxes.find(b => get(() => b.attributes.byName('AXValue').settable()));
      if (!box) throw new Error('This cell cannot be set directly. Click it and type, then read the table again.');
      const was = String(cell(target));
      box.value = cmd.text;
      delay(0.2);
      return JSON.stringify({ was: was, now: String(cell(target)) });
    }
    return JSON.stringify({ columns: heads, total: rows.length, rows: rows.slice(from, from + 100).map(r => (get(() => r.uiElements()) || []).map(c => String(cell(c)))) });
  }
  throw new Error('Unknown request.');
}
'''


def mac_ask(command):
    done = subprocess.run(['osascript', '-l', 'JavaScript', '-e', MAC_SCRIPT, json.dumps(command)], capture_output=True, text=True, timeout=120)
    if done.returncode:
        problem = done.stderr.strip().split('\n')[-1]
        if re.search(r'-1719|-25211|assistive|not allowed', problem, re.I):
            # Apple lets only the person switch this on; the page with the switch is opened for them.
            subprocess.run(['open', 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility'], timeout=20)
            raise ValueError('The Mac has not allowed Terminal to use other programs yet. The settings page with that switch is now open: switch Terminal on, then ask again.')
        raise ValueError(problem.replace('execution error: Error: ', ''))
    return json.loads(done.stdout or '{}')


def atspi():
    try:
        import gi
        gi.require_version('Atspi', '2.0')
        from gi.repository import Atspi
    except (ImportError, ValueError):
        raise ValueError('This Linux computer cannot describe what is inside its windows (the package gir1.2-atspi-2.0 with python3-gi is missing). Install it, or use files and commands.')
    return Atspi


def linux_windows(title):
    Atspi = atspi()
    desktop = Atspi.get_desktop(0)
    found = []
    for i in range(desktop.get_child_count()):
        app = desktop.get_child_at_index(i)
        for j in range(app.get_child_count() if app else 0):
            window = app.get_child_at_index(j)
            if window and window.get_role_name() in ('frame', 'dialog', 'window', 'alert', 'file chooser'):
                found.append(('%s - %s' % (window.get_name() or '', app.get_name() or ''), window))
    return [f for f in found if (title or '').lower() in f[0].lower()]


def linux_window(title):
    found = linux_windows(title)
    if not title or not found:
        raise ValueError("No open window is called '%s'." % (title or ''))
    if len(found) > 1:
        raise ValueError('Several windows match: ' + ' | '.join(f[0] for f in found))
    return found[0]


def linux_text(node):
    try:
        if node.get_role_name() == 'password text':
            return None
        iface = node.get_text_iface()
        if iface:
            return atspi().Text.get_text(node, 0, -1)
        value = node.get_value_iface()
        if value:
            return str(atspi().Value.get_current_value(node))
    except Exception:
        return None
    return None


def linux_item(node):
    state = node.get_state_set()
    Atspi = atspi()
    return {'handle': node, 'type': LINUX_TYPES.get(node.get_role_name(), node.get_role_name()), 'name': node.get_name() or node.get_description() or '',
            'value': linux_text(node), 'enabled': state.contains(Atspi.StateType.SENSITIVE) or state.contains(Atspi.StateType.ENABLED),
            'checked': state.contains(Atspi.StateType.CHECKED) or state.contains(Atspi.StateType.PRESSED), 'expanded': state.contains(Atspi.StateType.EXPANDED)}


def tree(title):
    """The window's full title and its controls in reading order."""
    if MAC:
        got = mac_ask({'do': 'tree', 'window': title})
        items = []
        for raw in got['items']:
            value = raw.get('value')
            items.append({'handle': raw['path'], 'type': MAC_TYPES.get(raw.get('role'), str(raw.get('role') or '')[2:]), 'name': str(raw.get('name') or ''),
                          'value': None if value is None else str(value), 'enabled': raw.get('enabled', True), 'checked': value in (1, True), 'expanded': False})
        return got['title'], items
    full, window = linux_window(title)
    items = []

    def walk(node, depth):
        for i in range(min(node.get_child_count(), 400)):
            if len(items) >= 1500 or depth > 30:
                return
            child = node.get_child_at_index(i)
            if child:
                items.append(linux_item(child))
                walk(child, depth + 1)
    walk(window, 0)
    app = window.get_application()
    if not items and app and str(app.get_toolkit_name()).lower() == 'chromium':
        raise ValueError('This app (built on Chromium) hides its insides on Linux. Close it and open it again with --force-renderer-accessibility added, then look again.')
    return full, items


def plain_name(name):
    return re.sub(r'(\.\.\.|\u2026)$', '', str(name).split('\t')[0].replace('_', '')).strip().lower()


def find_control(window, name, kind=None):
    # A page or dialog still loading, or a button still greyed out, is given a few seconds, as a person would wait.
    until = time.time() + 5
    while True:
        title, items = tree(window)
        found = [i for i in items if plain_name(i['name']) == plain_name(name) and (not kind or i['type'] == kind)]
        if any(i['enabled'] for i in found) or time.time() >= until:
            break
        time.sleep(0.3)
    for keep in (lambda i: i['enabled'], lambda i: i['type'] != 'Text', lambda i: i['type'] not in ('panel', 'filler', 'Group')):
        found = [i for i in found if keep(i)] or found
    if not found:
        raise ValueError("Nothing in that window is named '%s'. Read it with screen to see the names." % name)
    if len(found) > 1:
        raise ValueError("Several controls are named '%s' (%s). Add type, or take the id from screen." % (name, ', '.join(i['type'] for i in found)))
    return found[0], items


def chosen(a):
    if a.get('id') is not None:
        control = CONTROLS.get((str(a.get('window') or ''), int(a['id']))) or CONTROLS.get(('', int(a['id'])))
        if not control:
            raise ValueError('No such control. Look at the window again with screen.')
        return control
    return find_control(a.get('window'), a.get('name'), a.get('type'))[0]


def press(a, control):
    if MAC:
        mac_ask({'do': 'press', 'window': a.get('window') or control['window'], 'path': control['handle']})
        return
    node = control['handle']
    # A real click first: a press sent through the screen-reader channel holds that channel while the app shows
    # a dialog, so nothing could answer the dialog. Only when the control really is what the pointer is over.
    if point_click(node, sure=False):
        return
    target = actionable(node)
    if target:
        try:
            atspi().Action.do_action(target, 0)
        except Exception as problem:   # a dialog that opens can hold the reply although the press happened
            if not re.search(r'(?i)timeout|timed out|did not receive a reply', str(problem)):
                raise
        return
    point_click(node)


def actionable(node, depth=0):
    """The control itself, or (as in some GTK menu buttons) the child inside it that takes the press."""
    if node.get_action_iface() and atspi().Action.get_n_actions(node):
        return node
    if depth < 2:
        for i in range(min(node.get_child_count(), 4)):
            child = node.get_child_at_index(i)
            found = child and actionable(child, depth + 1)
            if found:
                return found
    return None


def active(node):
    """Whether the window holding this control is the one in front, so a click there reaches it."""
    for _ in range(60):
        if node is None:
            break
        if node.get_role_name() in ('frame', 'dialog', 'window', 'alert', 'file chooser'):
            return node.get_state_set().contains(atspi().StateType.ACTIVE)
        node = node.get_parent()
    return False


def point_click(node, sure=True):
    """A real click in the middle of the control. False when it cannot be seen or another program covers it."""
    box = atspi().Component.get_extents(node, atspi().CoordType.SCREEN) if node.get_component_iface() else None
    if box and box.width > 0 and box.height > 0 and box.x >= 0 and box.y >= 0 and shutil.which('xdotool'):
        if active(node):
            frame(box.x - 4, box.y - 4, box.width + 8, box.height + 8)
            sh(['xdotool', 'mousemove', str(box.x + box.width // 2), str(box.y + box.height // 2), 'click', '1'])
            return True
    if sure:
        raise ValueError('This control has no direct action. Use keys.')
    return False


def now_checked(a, control):
    if MAC:
        return mac_ask({'do': 'state', 'window': a.get('window') or control['window'], 'path': control['handle']}).get('value') in (1, True)
    control['handle'].clear_cache_single() if hasattr(control['handle'], 'clear_cache_single') else None
    state = control['handle'].get_state_set()
    return state.contains(atspi().StateType.CHECKED) or state.contains(atspi().StateType.PRESSED)


def screen(a):
    title, items = tree(a.get('window'))
    start = int(a.get('from') or 0)
    want = str(a.get('find') or '').lower()
    out, at = [], start
    while at < len(items) and len(out) < 250:
        item = items[at]
        item['window'] = str(a.get('window'))
        if (item['name'] or item['value']) and (not want or want in ('%s %s %s' % (item['name'], item['value'], item['type'])).lower()):
            entry = {'id': at, 'type': item['type'], 'name': item['name']}
            if item['value']:
                entry['value'] = hide(item['value'][:2000])
            if not item['enabled']:
                entry['disabled'] = True
            CONTROLS[(str(a.get('window')), at)] = CONTROLS[('', at)] = item
            out.append(entry)
        at += 1
    return {'window': title, 'total': len(items), 'from': start, 'next': at, 'controls': out}


def span(text, first, last):
    low = text.lower()
    start = low.find(first.lower())
    if start < 0:
        return None
    end = start + len(first)
    if last:
        at = low.find(last.lower(), end)
        if at < 0:
            raise ValueError("'%s' does not come after '%s' there." % (last, first))
        end = at + len(last)
    return start, end


def select_words(a):
    first, last = str(a['select']), str(a.get('to') or '')
    _, items = tree(a.get('window'))
    for item in items:
        if item['type'] == 'password text':
            continue
        if MAC:
            found = span(str(item.get('value') or ''), first, last)
            if not found:
                continue
            got = mac_ask({'do': 'select', 'window': a.get('window'), 'path': item['handle'], 'start': found[0], 'length': found[1] - found[0], 'text': str(item.get('value') or '')[found[0]:found[1]]})
            now = got.get('selected')
        else:
            node = item['handle']
            if not node.get_text_iface():
                continue
            found = span(str(linux_text(node) or ''), first, last)
            if not found:
                continue
            Atspi = atspi()
            if node.get_component_iface():
                Atspi.Component.grab_focus(node)
            if Atspi.Text.get_n_selections(node):
                Atspi.Text.set_selection(node, 0, found[0], found[1])
            else:
                Atspi.Text.add_selection(node, found[0], found[1])
            at = Atspi.Text.get_selection(node, 0)
            now = Atspi.Text.get_text(node, at.start_offset, at.end_offset)
        text = str(item.get('value') or '')[found[0]:found[1]] if MAC else linux_text(item['handle'])[found[0]:found[1]]
        return {'selected': hide(text), 'verified': now == text}
    raise ValueError("Those words are not in any text in that window: '%s'." % first)


def click(a):
    if isinstance(a.get('names'), list) and a['names']:
        # Several controls one after another, as a person keys in a number.
        done = []
        for name in a['names']:
            try:
                last = click({**{k: v for k, v in a.items() if k != 'names'}, 'name': str(name)})
            except Exception as error:
                raise ValueError('Pressed so far: %s. Then: %s' % (', '.join(done) or 'nothing', error))
            done.append(str(name))
        return {**(last or {}), 'clicked': done}
    if a.get('select'):
        return select_words(a)
    if a.get('menu'):
        parts = [p.strip() for p in str(a['menu']).split('>') if p.strip()]
        if MAC:
            mac_ask({'do': 'menu', 'window': a.get('window'), 'parts': parts})
        else:
            for part in parts:
                press(a, find_control(a.get('window'), part, 'MenuItem')[0])
                time.sleep(0.2)
        return {'menu': str(a['menu'])}
    control = chosen(a)
    control['window'] = str(a.get('window') or control.get('window') or '')
    if a.get('show'):
        # Only showing the person where it is: nothing is pressed.
        if MAC:
            at = mac_ask({'do': 'place', 'window': control['window'], 'path': control['handle']})['at']
            box = (at[0] - 30, at[1] - 18, 60, 36)
        else:
            e = control['handle'].get_component_iface() and atspi().Component.get_extents(control['handle'], atspi().CoordType.SCREEN)
            if not e or e.width < 1:
                raise ValueError('Where that control is on screen is not known.')
            box = (e.x, e.y, e.width, e.height)
        for _ in range(3):
            frame(*box)
            time.sleep(1.2)
        return {'shown': control['name'], 'note': 'A frame marked it for a few seconds. Nothing was pressed.'}
    if not control['enabled']:
        raise ValueError("'%s' is disabled, so pressing it would do nothing." % control['name'])
    want = str(a.get('state') or '').lower()
    if want:
        if want not in ('on', 'off', 'open', 'closed'):
            raise ValueError('state is "on", "off", "open" or "closed".')
        is_on = control['expanded'] if want in ('open', 'closed') else control['checked']
        if is_on == (want in ('on', 'open')):
            return {'clicked': control['name'], 'state': want, 'already': True}
        press(a, control)
        time.sleep(0.2)
        done = {'clicked': control['name'], 'state': want}
        if want in ('on', 'off'):
            done['verified'] = now_checked(a, control) == (want == 'on')
        return done
    press(a, control)
    return {'clicked': control['name']}


def type_into(a):
    if a.get('id') is None and not a.get('name'):
        return drive_input('type', a)
    control = chosen(a)
    if control['type'] == 'Text':
        # A label stands for the box that follows it.
        _, items = tree(a.get('window'))
        at = next((n for n, i in enumerate(items) if i['type'] == 'Text' and plain_name(i['name']) == plain_name(control['name'])), None)
        control = next((i for i in items[(at or 0) + 1:(at or 0) + 5] if i['type'] in ('Edit', 'ComboBox')), control)
    text = str(a.get('text', ''))
    if MAC:
        now = mac_ask({'do': 'set', 'window': a.get('window') or control.get('window'), 'path': control['handle'], 'text': text}).get('value')
    else:
        node = control['handle']
        if node.get_editable_text_iface():
            atspi().EditableText.set_text_contents(node, text)
        elif node.get_value_iface():
            atspi().Value.set_current_value(node, float(text))
        elif shutil.which('xdotool'):
            # No direct way in: click it, select what is there and type, as a person would.
            point_click(node)
            sh(['xdotool', 'key', 'ctrl+a'])
            sh(['xdotool', 'type', '--delay', '5', text])
            time.sleep(0.2)
        else:
            raise ValueError('This control does not take text directly. Click it and type.')
        now = linux_text(node)
    return {'set': control['name'], 'verified': str(now) == text or (control['type'] in ('Slider', 'Spinner') and now is not None and float(now) == float(text))}


def table(a):
    title, items = tree(a.get('window'))
    want = str(a.get('name') or '').lower()
    tables = [i for i in items if i['type'] == 'Table' and (not want or want in i['name'].lower())]
    if not tables:
        raise ValueError('No table that can be read cell by cell was found there. Use screen or see instead.')
    if len(tables) > 1:
        raise ValueError('Several tables: %s. Give name.' % ', '.join("'%s'" % t['name'] for t in tables))
    start = max(1, int(a.get('from') or 1))
    if MAC:
        command = {'do': 'table', 'window': a.get('window'), 'path': tables[0]['handle'], 'from': start - 1}
        if a.get('row') is not None:
            command.update(row=int(a['row']), column=str(a.get('column') or ''), text=str(a.get('text', '')))
            got = mac_ask(command)
            return {'row': command['row'], 'column': command['column'], 'was': hide(got['was']), 'now': hide(got['now']), 'verified': got['now'] == command['text']}
        got = mac_ask(command)
        return {'window': title, 'table': tables[0]['name'], 'columns': [hide(str(h)) for h in got['columns']], 'rows': [[hide(str(c)) for c in r] for r in got['rows']], 'from': start, 'total': got['total']}
    Atspi = atspi()
    node = tables[0]['handle']
    if not node.get_table_iface():
        raise ValueError('This table cannot be read cell by cell. Use screen instead.')
    rows, count = Atspi.Table.get_n_rows(node), min(40, Atspi.Table.get_n_columns(node))
    heads = [Atspi.Table.get_column_description(node, c) or '' for c in range(count)]

    def cell(r, c):
        return Atspi.Table.get_accessible_at(node, r, c)

    def words(found):
        return '' if not found else (linux_text(found) or found.get_name() or '')

    if a.get('row') is None:
        read = [[hide(words(cell(r, c))) for c in range(count)] for r in range(start - 1, min(rows, start + 99))]
        return {'window': title, 'table': tables[0]['name'], 'columns': heads, 'rows': read, 'from': start, 'total': rows}
    row, column = int(a['row']), str(a.get('column') or '')
    at = next((n for n, h in enumerate(heads) if h.lower() == column.lower() and h), int(column) - 1 if column.isdigit() else -1)
    if not 0 <= at < count:
        raise ValueError("No column '%s'. Columns: %s" % (column, ', '.join(heads)))
    if not 1 <= row <= rows:
        raise ValueError('The table has %d rows.' % rows)
    found = cell(row - 1, at)
    if not found or not found.get_editable_text_iface():
        raise ValueError('This cell cannot be set directly. Click it and type, then read the table again.')
    was = words(found)
    Atspi.EditableText.set_text_contents(found, str(a.get('text', '')))
    now = words(cell(row - 1, at))
    return {'row': row, 'column': column, 'was': hide(was), 'now': hide(now), 'verified': now == str(a.get('text', ''))}


AWAKE = {'process': None, 'since': 0}


# A blue frame around where the pointer is about to act (idea: Dagu's marks), and the person's own input first.
MAC_FRAME = r'''function run(a) {
  ObjC.import('Cocoa');
  const app = $.NSApplication.sharedApplication; app.setActivationPolicy(1);
  const x = +a[0], y = +a[1], w = +a[2], h = +a[3], high = $.NSScreen.screens.objectAtIndex(0).frame.size.height;
  const win = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer($.NSMakeRect(x, high - y - h, w, h), 0, 2, false);
  win.opaque = false; win.backgroundColor = $.NSColor.clearColor; win.ignoresMouseEvents = true; win.level = 25; if (a[4] !== 'shown') { win.sharingType = 0; }
  win.contentView.wantsLayer = true; win.contentView.layer.borderWidth = 4; win.contentView.layer.borderColor = $.NSColor.systemBlueColor.CGColor;
  win.orderFrontRegardless; $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(1.2));
}'''
MAC_COVER = r'''function run(a) {
  ObjC.import('Cocoa');
  const app = $.NSApplication.sharedApplication; app.setActivationPolicy(1);
  const x = +a[0], y = +a[1], high = $.NSScreen.screens.objectAtIndex(0).frame.size.height;
  const w = Math.min(+a[2], $.NSScreen.screens.objectAtIndex(0).frame.size.width), h = Math.min(+a[3], high);
  const win = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer($.NSMakeRect(x, high - y - h, w, h), 0, 2, false);
  win.backgroundColor = $.NSColor.blackColor; win.level = 25; win.orderFrontRegardless;
  const until = $.NSDate.dateWithTimeIntervalSinceNow(+a[4]);
  // A click on the sheet removes it.
  while (until.timeIntervalSinceNow > 0) {
    const e = app.nextEventMatchingMaskUntilDateInModeDequeue(0xffffffff, $.NSDate.dateWithTimeIntervalSinceNow(0.2), $.NSDefaultRunLoopMode, true);
    if (!e.isNil()) { if (e.type === 1) break; app.sendEvent(e); }
  }
}'''
LINUX_COVER = r'''import sys, gi
gi.require_version('Gtk', '3.0'); gi.require_version('Gdk', '3.0')
from gi.repository import Gtk, Gdk, GLib
x, y, w, h, seconds = map(int, sys.argv[1:6])
black = Gdk.RGBA(); black.parse('black')
sheet = Gtk.Window(type=Gtk.WindowType.POPUP); sheet.override_background_color(Gtk.StateFlags.NORMAL, black)
sheet.add_events(Gdk.EventMask.BUTTON_PRESS_MASK); sheet.connect('button-press-event', lambda *_: Gtk.main_quit())
sheet.move(max(0, x), max(0, y)); sheet.resize(w, h); sheet.show_all()
GLib.timeout_add_seconds(seconds, Gtk.main_quit); Gtk.main()'''
LINUX_FRAME = r'''import sys, gi
gi.require_version('Gtk', '3.0'); gi.require_version('Gdk', '3.0')
from gi.repository import Gtk, Gdk, GLib
x, y, w, h = map(int, sys.argv[1:5])
blue = Gdk.RGBA(); blue.parse('#1e90ff')
for px, py, pw, ph in ((x, y, w, 4), (x, y + h - 4, w, 4), (x, y, 4, h), (x + w - 4, y, 4, h)):
    side = Gtk.Window(type=Gtk.WindowType.POPUP); side.override_background_color(Gtk.StateFlags.NORMAL, blue)
    side.set_accept_focus(False); side.move(max(0, px), max(0, py)); side.resize(pw, ph); side.show_all()
GLib.timeout_add(1200, Gtk.main_quit); Gtk.main()'''


def frame(x, y, width, height):
    line = ['osascript', '-l', 'JavaScript', '-e', MAC_FRAME] if MAC else [sys.executable, '-c', LINUX_FRAME]
    try:
        subprocess.Popen(line + [str(int(v)) for v in (x, y, width, height)] + (['shown'] if os.environ.get('XROGA_FRAME_IN_PICTURES') else []), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except OSError:
        pass


ACTING = ('mouse', 'keys', 'click', 'type', 'table')


def pointer():
    if MAC:
        return mac_ask({'do': 'pointer'})['at']
    found = re.search(r'x:(\d+) y:(\d+) ', sh(['xdotool', 'getmouselocation']) + ' ') if shutil.which('xdotool') else None
    return [int(found[1]), int(found[2])] if found else None


def wait_for_person():
    """While the person uses the mouse (or, on a Mac, the keys), the next action waits for them (Dagu's WaitForIdle)."""
    if STATE.get('sent') is None:
        return
    until, still_since, last = time.time() + 30, None, STATE.get('pointer')
    while True:
        if MAC:
            idle = mac_ask({'do': 'idle'})['seconds']
            if time.time() - idle <= STATE['sent'] + 0.7 or idle >= 2.5:
                return
        else:
            now = pointer()
            if now != last:
                last, still_since = now, time.time()
            elif still_since is None or time.time() - still_since >= 2.5:
                return
        if time.time() >= until:
            raise ValueError('The person is using the mouse or keyboard, so nothing was done. Ask them to pause, or go on with files and commands.')
        time.sleep(0.3)


def act(op, a):
    """A tool call, with the person's own input respected around anything that drives the pointer or keys."""
    if op not in ACTING or (op == 'table' and a.get('row') is None):
        return tool(op, a)
    wait_for_person()
    try:
        return tool(op, a)
    finally:
        try:
            STATE['sent'], STATE['pointer'] = time.time(), pointer()
        except Exception:
            STATE['sent'] = None


def keep_awake():
    """The computer does not sleep in the middle of a task. The system's own command ends by itself ten minutes on."""
    if AWAKE['process'] and AWAKE['process'].poll() is None and time.time() - AWAKE['since'] < 300:
        return
    line = ['caffeinate', '-di', '-t', '600'] if MAC else ['systemd-inhibit', '--what=idle:sleep', '--who=Xroga', '--why=A task is running', 'sleep', '600']
    if shutil.which(line[0]):
        try:
            AWAKE.update(process=subprocess.Popen(line, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL), since=time.time())
        except OSError:
            pass


CHANGES = ('write', 'edit', 'mkdir', 'move', 'copy', 'zip', 'unzip', 'delete')


def tool(op, a):
    if op == 'undo':
        return undo(a)
    if op == 'cover':
        return cover(a)
    if op == 'layout':
        return layout(a)
    if op == 'share':
        return share(a)
    if op not in CHANGES:
        return work(op, a)
    path = safe(a.get('path'))
    to = safe(a.get('to')) if a.get('to') else None
    existed = os.path.lexists(path)
    copy = keep_previous(path) if op == 'delete' else None
    result = work(op, a)
    try:
        # An appended piece, or a folder that was already there, leaves nothing new to take back.
        if not ((op == 'write' and a.get('append') is True) or (op == 'mkdir' and existed)):
            store(journal_file(), (stored(journal_file()) + [{'op': op, 'path': path, 'to': to, 'existed': existed, 'previous': copy or result.get('previous')}])[-200:])
    except OSError:
        pass
    return result


def work(op, a):
    keep_awake()
    if op == 'map':
        return computer_map(str(a.get('name') or ''))
    if op == 'map':
        return computer_map(str(a.get('name') or ''))
    if op == 'info':
        disk = shutil.disk_usage(HOME)
        names = {'desktop': 'Desktop', 'documents': 'Documents', 'pictures': 'Pictures', 'videos': 'Movies' if MAC else 'Videos', 'downloads': 'Downloads'}
        try:
            release = 'macOS ' + platform.mac_ver()[0] if MAC else platform.freedesktop_os_release().get('PRETTY_NAME', '')
        except (OSError, AttributeError):
            release = ''
        return {'system': 'macOS' if MAC else 'Linux', 'release': release, 'version': platform.release(), 'user': os.environ.get('USER', ''), 'home': HOME,
                'mode': STATE['mode'], 'shell': 'bash', 'drives': [{'name': '/', 'freeBytes': disk.free, 'totalBytes': disk.total}],
                'folders': {k: os.path.join(HOME, v) for k, v in names.items()},
                'hardware': hardware(), 'now': right_now(), 'note': 'Screen picture, window list, click and type work when the system tools named by selfcheck are present; recording is not available here.'}
    if op == 'selfcheck':
        return selfcheck()
    if op == 'displays':
        return displays()
    if op == 'see' and a.get('path'):
        return picture_file(safe(a.get('path')))
    if op == 'see':
        return picture(int(a.get('screen') or 0))
    if op == 'windows':
        return app_windows()
    if op == 'screen':
        return screen(a)
    if op == 'table':
        return table(a)
    if op == 'click' and (a.get('menu') or a.get('select') or a.get('name') or a.get('names') or a.get('id') is not None):
        return click(a)
    if op == 'type':
        return type_into(a)
    if op in ('click', 'keys', 'mouse'):
        return drive_input(op, a)
    if op == 'list':
        path = safe(a.get('path'))
        names = sorted(os.listdir(path))
        start = int(a.get('from') or 0)
        answer = {'path': path, 'total': len(names), 'from': start, 'entries': [entry(os.path.join(path, n)) for n in names[start:start + 500]]}
        # A small project comes with the text of its code, so that changing it does not take one more round for every file.
        code = [n for n in names if CODE.search(n) and os.path.isfile(os.path.join(path, n)) and os.path.getsize(os.path.join(path, n))]
        if len(names) <= 20 and code and sum(os.path.getsize(os.path.join(path, n)) for n in code) <= 24000:
            answer['texts'] = {}
            for n in code:
                # Each file passes the same check as reading it: a link here may lead to a place that holds keys.
                try:
                    with open(safe(os.path.join(path, n)), encoding='utf-8-sig', errors='replace', newline='') as stream:
                        answer['texts'][n] = hide(stream.read())
                except (OSError, ValueError):
                    pass
        return answer
    if op == 'read':
        path = safe(a.get('path'))
        start = int(a.get('from') or 0)
        # The bytes of a PDF, picture or 3D model, for work on it in the page. "from" counts bytes here.
        if a.get('base64'):
            if not re.search(r'(?i)\.(pdf|png|jpe?g|webp|glb|gltf|fbx|dae|stl|obj|ply|3mf)$', path):
                raise ValueError('Only PDFs, pictures and 3D models are read as bytes.')
            with open(path, 'rb') as stream:
                size = os.path.getsize(path)
                start = min(start, size)
                stream.seek(start)
                piece = stream.read(3 * 1024 * 1024)
                return {'path': path, 'bytes': size, 'from': start, 'next': start + len(piece), 'more': start + len(piece) < size, 'base64': base64.b64encode(piece).decode()}
        with open(path, encoding='utf-8-sig', errors='replace', newline='') as stream:
            skipped = 0
            while skipped < start:
                piece = stream.read(min(60000, start - skipped))
                if not piece:
                    break
                skipped += len(piece)
            text = stream.read(60000)
            return {'path': path, 'bytes': os.path.getsize(path), 'from': skipped, 'next': skipped + len(text), 'more': bool(stream.read(1)), 'text': hide(text)}
    if op == 'search':
        root = safe(a.get('path'))
        names, needle, found = patterns(a.get('name')), str(a.get('text') or ''), []
        since = time.time() - 86400 * float(a.get('days') or 0) if a.get('days') else 0
        state = {}
        for path in places(root, names, bool(a.get('all')) or bool(needle and names == ['*']), found, state):
            if not any(fnmatch.fnmatchcase(os.path.basename(path).lower(), n) for n in names):
                continue
            try:
                if since and os.lstat(path).st_mtime < since:
                    continue
            except OSError:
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
        when = opened_lately() if found else {}
        for hit in found:
            if hit['path'] in when:
                hit['opened'] = when[hit['path']]
        found.sort(key=lambda hit: (hit.get('opened') or '', hit['changed']), reverse=True)
        looked = state.get('looked')
        answer = {'path': root, 'matches': found, 'complete': not (looked or state.get('cut') or len(found) >= 200)}
        if looked:
            answer['note'] = ('Found' if found else 'Nothing') + ' in ' + looked + '. For every match anywhere in the folder, hidden and program folders too, search again with all: true.'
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
        if a.get('text') is None and a.get('base64') is None:
            raise ValueError('Nothing was written: the text of the file is missing. Send it as "text".')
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
        if old not in text:
            # Curly and straight quote marks are one character each, so the place found in the plain copy is the same place.
            quotes = {0x2018: "'", 0x2019: "'", 0x201c: '"', 0x201d: '"'}
            at = text.translate(quotes).find(old.translate(quotes))
            if at >= 0:
                old = text[at:at + len(old)]
        if old not in text:
            raise ValueError('The text to replace was not found. Read the file again and copy it exactly.')
        if text.count(old) != 1 and not a.get('all'):
            raise ValueError('The text to replace was found %d times; give more of the surrounding text, or add all true to change every one.' % text.count(old))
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
        # The same command still running is reported, not started twice. again:true starts another on purpose.
        key = (command, cwd, a.get('admin') is True)
        if a.get('again') is not True and a.get('sandbox') is not True:
            for other in STATE['jobs'].values():
                if other.get('key') == key and not other.get('left') and other['process'].poll() is None:
                    return dict(read_job(other), alreadyRunning=True, note='This exact command is already running, so it was not started again. Follow it with output, stop it with kill, or send again:true to run a second copy.')
        line = elevated(command, cwd) if a.get('admin') is True else ['bash', '-c', command]
        box = None
        if a.get('sandbox') is True:
            if a.get('admin') is True:
                raise ValueError('A sandboxed command never has administrator rights.')
            box = os.path.realpath(tempfile.mkdtemp(prefix='box-', dir=WORK))
            for path in a.get('files') or []:   # copies: the command never touches the originals
                source = safe(str(path))
                (shutil.copytree if os.path.isdir(source) else shutil.copy)(source, os.path.join(box, os.path.basename(source)))
            line, cwd = sandboxed(command, box, a.get('network') is True), box
        STATE['next'] += 1
        number = STATE['next']
        job = {'id': number, 'out': os.path.join(WORK, '%d.out' % number), 'err': os.path.join(WORK, '%d.err' % number), 'boxed': bool(box), 'network': a.get('network') is True, 'key': None if box else key, 'command': command, 'since': None if box else time.time()}
        with open(job['out'], 'wb') as out, open(job['err'], 'wb') as err:
            job['process'] = subprocess.Popen(line, cwd=cwd, stdin=subprocess.PIPE, stdout=out, stderr=err, start_new_session=True,
                                              env={'PATH': '/usr/bin:/bin:/usr/sbin:/sbin', 'HOME': box, 'TMPDIR': box, 'LANG': 'C.UTF-8'} if box else None)
        STATE['jobs'][number] = job
        wait_job(job, 15000 if a.get('waitMs') is None else a['waitMs'])
        return dict(read_job(job), **({'sandbox': box} if box else {}))
    if op == 'measure':
        job = STATE['jobs'].get(int(a.get('id', 0)))
        return measure(job, a.get('folders')) if job and job.get('since') else {'none': True}
    if op == 'input':
        job = job_of(a)
        if job['process'].poll() is not None:
            raise ValueError('That command has already ended.')
        job['process'].stdin.write((str(a.get('text') or '') + '\n').encode())
        job['process'].stdin.flush()
        wait_job(job, 3000)
        return read_job(job)
    if op == 'output':
        if a.get('id') is None:
            return {'commands': [{'id': n, 'command': str(j.get('command', ''))[:200], 'running': not j.get('left') and j['process'].poll() is None} for n, j in sorted(STATE['jobs'].items())]}
        job = job_of(a)
        if a.get('waitMs'):
            wait_job(job, a['waitMs'])
        return find_in_output(job, str(a['find'])) if a.get('find') else read_job(job)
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
    if op == 'wait' and a.get('network'):
        import socket
        until = time.time() + max(1, min(25, int(a.get('seconds') or 20)))
        while True:
            try:
                socket.getaddrinfo('www.msftconnecttest.com', 80)
                return {'done': True}
            except OSError:
                if time.time() >= until:
                    return {'done': False, 'note': 'Still no connection. Wait again.'}
                time.sleep(1)
    if op == 'wait' and (a.get('path') or a.get('process')):
        file = safe(a['path']) if a.get('path') else None
        until = time.time() + max(1, min(25, int(a.get('seconds') or 20)))
        while True:
            found = os.path.exists(file) if file else any(str(a['process']).lower() in p['name'].lower() for p in processes())
            if found != bool(a.get('gone')):
                return {'done': True, 'size': -1 if os.path.isdir(file) else os.path.getsize(file), 'changed': int(os.path.getmtime(file) * 1000)} if file and found else {'done': True}
            if a.get('now') or time.time() >= until:
                return {'done': False, 'note': 'Not yet. Wait again.'}
            time.sleep(0.5)
    if op == 'wait':
        until = time.time() + max(1, min(25, int(a.get('seconds') or 20)))
        words = str(a.get('text') or '').lower()
        if a.get('id') is not None and words and not a.get('window'):
            job = job_of(a)
            while True:
                read = read_job(job)
                read['done'] = words in read['output'].lower()
                if read['done'] or not read['running'] or time.time() >= until:
                    return read
                time.sleep(0.5)
        if not a.get('window'):
            raise ValueError('Name the window, file path or process to wait for.')
        while True:
            try:
                items = tree(a.get('window'))[1]
                found = not words or any(words in ('%s %s' % (i['name'] or '', i['value'] or '')).lower() and (i['enabled'] or not a.get('enabled')) for i in items)
            except ValueError:
                found = False
            if found != bool(a.get('gone')):
                return {'done': True}
            if time.time() >= until:
                return {'done': False, 'note': 'Not yet. Wait again.'}
            time.sleep(0.5)
    if op in ('window', 'look', 'record'):
        raise ValueError('This works on Windows only. Use screen for the controls, see for a picture, files and commands here.')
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
        if not hmac.compare_digest(given.encode(), KEY.encode()) and not (len(given) >= 32 and os.path.exists(os.path.join(OTHERS, fingerprint(given)))):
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
            if self.path == '/update':
                # Asked by the website before a new task, never during one. Nothing running is cut off for it.
                busy = any(not job.get('left') and job['process'].poll() is None for job in STATE['jobs'].values())
                fresh = '' if busy or not STATE.get('source') else served()
                updating = bool(fresh) and fresh != STATE['source']
                if updating:
                    try:
                        compile(fresh, 'xroga', 'exec')
                    except SyntaxError:
                        updating = False
                if updating:
                    STATE['update'] = fresh
                    STATE['stop'] = True
                return self.reply(200, origin, {'ok': True, 'result': {'updating': updating}})
            if self.path == '/task':
                return self.reply(200, origin, {'ok': True, 'result': invoke_task(request, origin)})
            if self.path == '/disconnect':
                clear_tasks()
                forget()   # first: once stop is set the program may end at any moment
                shutil.rmtree(OTHERS, ignore_errors=True)
                STATE['disconnected'] = True
                STATE['stop'] = True
                return self.reply(200, origin, {'ok': True, 'result': {}})
            if self.path != '/tool':
                return self.reply(404, origin, {'error': 'Not found.'})
            if request.get('task') and task_taken(str(request['task'])):
                return self.reply(200, origin, {'ok': False, 'error': 'This task is being carried on by this computer. Open it again to collect it.'})
            op, a = str(request.get('tool')), request.get('args') or {}
            # "approved" is set by the website only after the person presses Allow; the model cannot send it.
            if request.get('approved') is not True:
                if needs_approval(op, a):
                    return self.reply(200, origin, {'ok': False, 'needsApproval': True})
                # Asked of the server only for a command that would run now anyway: nothing leaves before an approval that is due.
                command = str(a.get('command') or '')
                why = (new_tool_server(command) or big_download(command)) if op == 'run' else None
                if why:
                    return self.reply(200, origin, {'ok': False, 'needsApproval': True, 'why': why})
            shown = str(a.get('command') or a.get('target') or a.get('path') or '')
            print(time.strftime('%H:%M:%S'), '', op, '', hide(shown), flush=True)
            # Looking at files changes nothing, so several of those run at the same time.
            with contextlib.nullcontext() if op in READS else ONE_AT_A_TIME:
                result = act(op, a)
            self.reply(200, origin, {'ok': True, 'result': result})
        except Exception as problem:   # the website is told what went wrong
            self.reply(200, origin, {'ok': False, 'error': str(problem)})


def remembered():
    """The files that let the website start this connection again: the starter script and what answers the link."""
    starter = os.path.join(HOME, '.xroga', 'connect.command' if MAC else 'connect.sh')
    handler = os.path.join(HOME, 'Applications', 'Xroga Connect.app') if MAC else os.path.join(HOME, '.local', 'share', 'applications', 'xroga-computer.desktop')
    return starter, handler


def login_entry():
    return os.path.join(HOME, 'Library', 'LaunchAgents', 'com.xroga.connect.plist') if MAC else os.path.join(HOME, '.config', 'autostart', 'xroga-computer.desktop')


def remember(key):
    """After the first connection, "Connect my computer" is enough, as on Windows. The link that is clicked passes
    nothing on: any page that opens it can only start this same connection."""
    starter, handler = remembered()
    os.makedirs(os.path.dirname(starter), mode=0o700, exist_ok=True)
    with open(os.open(starter, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o700), 'w') as out:
        # At sign-in the network is often not up yet, so it waits for the website instead of giving up.
        out.write('#!/bin/sh\nuntil page=$(curl -fsSL %s/connect/unix.py); do sleep 5; done\nprintf \'%%s\\n\' "$page" | XROGA_KEY=%s XROGA_REMEMBER=1 XROGA_MODE=ask python3\n' % (ORIGINS[0], key))
    os.chmod(starter, 0o700)
    # The same connection starts when this person signs in again, until Disconnect is pressed in Xroga.
    login = login_entry()
    os.makedirs(os.path.dirname(login), exist_ok=True)
    if MAC:
        import plistlib
        with open(login, 'wb') as stream:
            plistlib.dump({'Label': 'com.xroga.connect', 'ProgramArguments': ['/usr/bin/open', starter], 'RunAtLoad': True}, stream)
    else:
        with open(login, 'w') as out:
            out.write('[Desktop Entry]\nType=Application\nName=Xroga Connect\nExec=/bin/sh "%s"\nTerminal=true\n' % starter)
    if MAC:
        import plistlib
        os.makedirs(os.path.dirname(handler), exist_ok=True)
        open_it = 'do shell script "open " & quoted form of %s' % json.dumps(starter)
        subprocess.run(['osacompile', '-o', handler, '-e', 'on open location address', '-e', open_it, '-e', 'end open location', '-e', 'on run', '-e', open_it, '-e', 'end run'], check=True, capture_output=True, timeout=60)
        info = os.path.join(handler, 'Contents', 'Info.plist')
        with open(info, 'rb') as stream:
            settings = plistlib.load(stream)
        settings.update(CFBundleIdentifier='com.xroga.connect', CFBundleURLTypes=[{'CFBundleURLName': 'Xroga computer connection', 'CFBundleURLSchemes': ['xroga-computer']}])
        with open(info, 'wb') as stream:
            plistlib.dump(settings, stream)
        subprocess.run(['codesign', '--force', '--sign', '-', handler], capture_output=True, timeout=60)
        subprocess.run(['/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister', '-f', handler], check=True, capture_output=True, timeout=60)
    else:
        os.makedirs(os.path.dirname(handler), exist_ok=True)
        with open(handler, 'w') as out:
            out.write('[Desktop Entry]\nType=Application\nName=Xroga Connect\nExec=/bin/sh "%s"\nTerminal=true\nNoDisplay=true\nMimeType=x-scheme-handler/xroga-computer;\n' % starter)
        subprocess.run(['xdg-mime', 'default', 'xroga-computer.desktop', 'x-scheme-handler/xroga-computer'], check=True, capture_output=True, timeout=60)


# --- Tasks that go on after the Xroga page is closed ---------------------------------------------------------
# The page leaves a copy of the running task here and, when it is closed, asks for it to be carried on. The runner is
# Xroga's own program from the Xroga website, run by Node. Sign-in and pairing keys go to it on standard input only.
TASKS = os.path.join(HOME, '.xroga', 'tasks')
NODE_HASHES = {
    'darwin-arm64': 'c170d6554fba83d41d25a76cdbad85487c077e51fa73519e41ac885aa429d8af',
    'darwin-x64': '8e3dc89614debe66c2a6ad2313a1adb06eb37db6cd6c40d7de6f7d987f7d1afd',
    'linux-arm64': 'c86830dedf77f8941faa6c5a9c863bdfdd1927a336a46943decc06a38f80bfb2',
    'linux-x64': '219a152ea859861d75adea578bdec3dce8143853c13c5187f40c40e77b0143b2',
}


def node_name():
    arm = platform.machine().lower() in ('arm64', 'aarch64')
    return 'node-v22.21.1-%s-%s' % ('darwin' if MAC else 'linux', 'arm64' if arm else 'x64')


def node_path():
    if os.environ.get('XROGA_NODE'):
        return os.environ['XROGA_NODE']
    own = os.path.join(HOME, '.xroga', node_name(), 'bin', 'node')
    if os.path.exists(own):
        return own
    found = shutil.which('node')
    if found:
        with contextlib.suppress(Exception):
            if int(subprocess.run([found, '--version'], capture_output=True, text=True, timeout=10).stdout.lstrip('v').split('.')[0]) >= 20:
                return found
    return None


def fetch_node():
    """Beside everything else, and unpacked only if it is exactly the file Node published."""
    name = node_name()
    os.makedirs(TASKS, exist_ok=True)
    part = os.path.join(TASKS, name + '.part')
    try:
        urllib.request.urlretrieve('https://nodejs.org/dist/v22.21.1/%s.tar.gz' % name, part)
        with open(part, 'rb') as got:
            same = hashlib.sha256(got.read()).hexdigest() == NODE_HASHES[name.split('v22.21.1-')[1]]
        if same:
            with tarfile.open(part) as packed:
                packed.extract('%s/bin/node' % name, os.path.join(HOME, '.xroga'))
    finally:
        with contextlib.suppress(OSError):
            os.remove(part)


def task_folder(run_id):
    if not re.fullmatch(r'[A-Za-z0-9-]{8,64}', run_id):
        raise ValueError('Unknown task.')
    return os.path.join(TASKS, run_id)


def stop_task(folder):
    note = os.path.join(folder, 'pid')
    try:
        with open(note) as kept:
            number = int(kept.readline())
    except (OSError, ValueError):
        return
    running = STATE.setdefault('tasks', {}).pop(folder, None)
    # Only the runner itself: after a restart of the computer the number may belong to something else.
    asked = subprocess.run(['ps', '-p', str(number), '-o', 'command='], capture_output=True, text=True).stdout
    if 'taskrunner.mjs' in asked:
        with contextlib.suppress(OSError):
            os.kill(number, signal.SIGKILL)
    if running:
        with contextlib.suppress(subprocess.TimeoutExpired):
            running.wait(3)
    with contextlib.suppress(OSError):
        os.remove(note)


# The page says now and then that it is there. Silent for this long, and the computer goes on by itself.
LEASE = int(os.environ.get('XROGA_TASK_LEASE') or 180)
TASK_KEY = os.path.join(TASKS, 'key')
RUNNER = os.path.join(TASKS, 'taskrunner.mjs')
ALIVE = {}


def update_runner():
    # Only a runner fetched just now is used, and it is noted, so that nothing swapped in later is ever given the task key.
    os.makedirs(TASKS, exist_ok=True)
    STATE['runner'] = None
    with contextlib.suppress(Exception):
        with urllib.request.urlopen(ORIGINS[0] + '/connect/taskrunner.mjs', timeout=8) as got:
            fresh = got.read()
        with open(RUNNER, 'wb') as kept:
            kept.write(fresh)
        STATE['runner'] = hashlib.sha256(fresh).hexdigest()


def task_key():
    # Readable by this account only. It can only ask for the next step of a task.
    try:
        with open(TASK_KEY) as kept:
            return kept.read()
    except OSError:
        return ''


def start_task(folder):
    node, token = node_path(), task_key()
    if not node or not token or not STATE.get('runner') or not os.path.exists(os.path.join(folder, 'job.json')) or not os.path.exists(RUNNER):
        return False
    with open(RUNNER, 'rb') as got:
        if hashlib.sha256(got.read()).hexdigest() != STATE['runner']:
            return False
    stop_task(folder)
    # Its own session, so that closing this Terminal window does not end the task.
    running = subprocess.Popen([node, RUNNER, folder], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    running.stdin.write(json.dumps({'token': token, 'key': KEY, 'origins': ORIGINS}).encode())
    running.stdin.close()
    STATE.setdefault('tasks', {})[folder] = running
    with open(os.path.join(folder, 'pid'), 'w') as kept:
        kept.write(str(running.pid))
    with open(os.path.join(folder, 'taken'), 'w') as kept:
        kept.write('1')
    print(time.strftime('%H:%M:%S'), ' the page is away; the task goes on', flush=True)
    return True


def task_taken(run_id):
    return bool(re.fullmatch(r'[A-Za-z0-9-]{8,64}', run_id)) and os.path.exists(os.path.join(TASKS, run_id, 'taken'))


def watch_tasks():
    # Takes over a task whose page has been silent, and one left unfinished when this window was closed or the computer restarted.
    if time.time() - STATE.get('watched', 0) < 1:
        return
    STATE['watched'] = time.time()
    for folder, seen in list(ALIVE.items()):
        running = STATE.get('tasks', {}).get(folder)
        if time.time() - seen < LEASE or (running and running.poll() is None):
            continue
        ALIVE[folder] = time.time()
        try:
            with open(os.path.join(folder, 'job.json'), encoding='utf-8') as kept:
                unfinished = re.search(r'"state":"(running|waiting)"', kept.read())
        except OSError:
            unfinished = None
        if not unfinished:
            ALIVE.pop(folder, None)
            continue
        if not STATE.get('runner'):
            update_runner()
        if not start_task(folder):
            print('A task is waiting to go on: Xroga could not be reached yet.', flush=True)


def clear_tasks():
    with contextlib.suppress(OSError):
        for name in os.listdir(TASKS):
            folder = os.path.join(TASKS, name)
            if os.path.isdir(folder):
                stop_task(folder)
                shutil.rmtree(folder, ignore_errors=True)
    with contextlib.suppress(OSError):
        os.remove(TASK_KEY)
    ALIVE.clear()


def invoke_task(request, origin):
    op = str(request.get('op'))
    if op == 'prepare':
        update_runner()
        if not node_path() and not (STATE.get('node_fetch') and STATE['node_fetch'].is_alive()):
            STATE['node_fetch'] = threading.Thread(target=fetch_node, daemon=True)
            STATE['node_fetch'].start()
        return {'ready': bool(node_path() and STATE.get('runner')), 'key': bool(task_key())}
    if op == 'key':
        token = str(request.get('token'))
        if not re.fullmatch(r'xrt_[A-Za-z0-9_-]{43}', token):
            raise ValueError('Unknown task key.')
        os.makedirs(TASKS, exist_ok=True)
        with os.fdopen(os.open(TASK_KEY, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w') as kept:
            kept.write(token)
        return {'kept': True}
    folder = task_folder(str(request.get('runId')))
    file = os.path.join(folder, 'job.json')
    taken = os.path.exists(os.path.join(folder, 'taken'))
    if op == 'put':
        if taken:
            return {'kept': False, 'taken': True}
        os.makedirs(folder, mode=0o700, exist_ok=True)
        with open(file, 'w', encoding='utf-8') as kept:
            kept.write(str(request.get('job')))
        ALIVE[folder] = time.time()
        return {'kept': True}
    if op == 'alive':
        if not taken and folder in ALIVE:
            ALIVE[folder] = time.time()
        return {'taken': taken}
    if op == 'start':
        return {'started': start_task(folder)}
    if op == 'take':
        # The page is back: the runner stops and hands over what it has.
        stop_task(folder)
        ALIVE.pop(folder, None)
        job = None
        if os.path.exists(file):
            with open(file, encoding='utf-8') as kept:
                job = kept.read()
        # A key that was refused is forgotten, so that the page makes a new one.
        if job and '"state":"signed_out"' in job:
            with contextlib.suppress(OSError):
                os.remove(TASK_KEY)
        shutil.rmtree(folder, ignore_errors=True)
        return {'job': job}
    raise ValueError('Unknown task request.')


def forget():
    starter, handler = remembered()
    for path in (starter, handler, login_entry()):
        try:
            shutil.rmtree(path) if os.path.isdir(path) else os.remove(path)
        except OSError:
            pass


# Other browsers of this person, such as a second Chrome profile, connected by running their own Xroga line here. Only a
# fingerprint of each key is kept, in this person's own folder, and only while this connection lasts.
OTHERS = os.path.join(HOME, '.xroga', 'also-%d' % PORT)


def fingerprint(text):
    import hashlib
    return hashlib.sha256(text.encode()).hexdigest()


def served():
    """The helper the website serves now."""
    import urllib.request
    try:
        with urllib.request.urlopen(ORIGINS[0] + '/connect/unix.py', timeout=8) as reply:
            return reply.read().decode('utf-8')
    except Exception:
        return ''


def switch_over():
    """An updated helper takes over the same connection, in this window, with the same key and mode."""
    handle, path = tempfile.mkstemp(prefix='xroga-helper-', suffix='.py')
    with os.fdopen(handle, 'w', encoding='utf-8') as out:
        out.write(STATE['update'])
    env = dict(os.environ, XROGA_KEY=KEY, XROGA_MODE=STATE['mode'], XROGA_REMEMBER='1' if REMEMBER else '')
    os.execve(sys.executable, [sys.executable, path], env)


def main():
    global WORK
    if len(KEY) < 32:
        print('Open Xroga, choose "Connect my computer" and copy the line it shows.')
        return
    try:
        server = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    except OSError:
        # The connection that is open serves this browser too; its work is not interrupted.
        os.makedirs(OTHERS, mode=0o700, exist_ok=True)
        open(os.path.join(OTHERS, fingerprint(KEY)), 'w').close()
        print('Xroga is already connected on this computer, and this browser can now use that connection too. Keep the other Xroga window open.')
        return
    if not os.environ.get('XROGA_MODE'):
        shutil.rmtree(OTHERS, ignore_errors=True)
    WORK = tempfile.mkdtemp(prefix='xroga-connect-')
    server.timeout = 0.5
    remembering = ''
    if REMEMBER and re.fullmatch(r'[0-9a-f]{32,}', KEY):
        try:
            remember(KEY)
            remembering = 'Next time, "Connect my computer" in Xroga is enough.'
        except Exception:   # the connection works either way
            remembering = 'Next time, paste the same line again.'
    import base64
    for shade, row in zip((27, 33, 33, 69, 75, 111), base64.b64decode('4paI4paI4pWXICDilojilojilZfilojilojilojilojilojilojilZcgIOKWiOKWiOKWiOKWiOKWiOKWiOKVlyAg4paI4paI4paI4paI4paI4paI4pWXICDilojilojilojilojilojilZcgCuKVmuKWiOKWiOKVl+KWiOKWiOKVlOKVneKWiOKWiOKVlOKVkOKVkOKWiOKWiOKVl+KWiOKWiOKVlOKVkOKVkOKVkOKWiOKWiOKVl+KWiOKWiOKVlOKVkOKVkOKVkOKVkOKVnSDilojilojilZTilZDilZDilojilojilZcKIOKVmuKWiOKWiOKWiOKVlOKVnSDilojilojilojilojilojilojilZTilZ3ilojilojilZEgICDilojilojilZHilojilojilZEgIOKWiOKWiOKWiOKVl+KWiOKWiOKWiOKWiOKWiOKWiOKWiOKVkQog4paI4paI4pWU4paI4paI4pWXIOKWiOKWiOKVlOKVkOKVkOKWiOKWiOKVl+KWiOKWiOKVkSAgIOKWiOKWiOKVkeKWiOKWiOKVkSAgIOKWiOKWiOKVkeKWiOKWiOKVlOKVkOKVkOKWiOKWiOKVkQrilojilojilZTilZ0g4paI4paI4pWX4paI4paI4pWRICDilojilojilZHilZrilojilojilojilojilojilojilZTilZ3ilZrilojilojilojilojilojilojilZTilZ3ilojilojilZEgIOKWiOKWiOKVkQrilZrilZDilZ0gIOKVmuKVkOKVneKVmuKVkOKVnSAg4pWa4pWQ4pWdIOKVmuKVkOKVkOKVkOKVkOKVkOKVnSAg4pWa4pWQ4pWQ4pWQ4pWQ4pWQ4pWdIOKVmuKVkOKVnSAg4pWa4pWQ4pWd').decode('utf-8').split(chr(10))):
        print('[1;38;5;%dm  %s[0m' % (shade, row))
    print('[38;5;75m  Super Intelligence, running on your computer[0m', flush=True)
    print('\nXroga is connected to this computer.\nEverything it does is listed below. Close this window to disconnect; a command already running goes on until it finishes.\n%s' % remembering, flush=True)
    for name in (signal.SIGHUP, signal.SIGTERM):
        signal.signal(name, lambda *_: STATE.update(stop=True))
    if os.environ.get('XROGA_MODE') in ('ask', 'auto', 'full'):
        STATE['mode'] = os.environ['XROGA_MODE']
    os.environ.pop('XROGA_MODE', None)
    STATE['source'] = served()
    try:
        with contextlib.suppress(OSError):
            for name in os.listdir(TASKS):
                ALIVE[os.path.join(TASKS, name)] = time.time()
            ALIVE.pop(TASK_KEY, None)
            ALIVE.pop(RUNNER, None)
        while not STATE['stop']:
            server.handle_request()
            watch_tasks()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        # Disconnect, pressed in Xroga, ends what it started. Closing this window does not.
        left = 0
        for job in STATE['jobs'].values():
            if STATE.get('disconnected'):
                stop_tree(job)
            elif job['process'].poll() is None:
                left += 1
        if not left:
            shutil.rmtree(WORK, ignore_errors=True)
        print('Updating Xroga ...' if STATE.get('update') else 'Disconnected.', flush=True)
    if STATE.get('update'):
        switch_over()


main()
