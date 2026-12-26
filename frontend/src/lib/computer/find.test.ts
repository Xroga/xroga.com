import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const helper = (name: string) => fileURLToPath(new URL(`../../../public/connect/${name}`, import.meta.url));
const linux = process.platform === 'win32' ? ['wsl', '-d', 'Ubuntu', '--', 'python3', '-'] : ['python3', '-'];
const hasLinux = spawnSync(linux[0]!, [...linux.slice(1, -1), '--version']).status === 0;
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

test('Mac and Linux: a plain word, a choice of kinds and an age find what they mean, what was opened lately first', { skip: !hasLinux }, () => {
  const source = Buffer.from(readFileSync(helper('unix.py'))).toString('base64');
  const program = `
import base64, json, os, tempfile, time
home = tempfile.mkdtemp(); os.environ['HOME'] = home; os.environ.pop('XDG_DATA_HOME', None)
def put(path, age=0, text='x'):
    path = os.path.join(home, path); os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w') as out: out.write(text)
    then = time.time() - age * 86400; os.utime(path, (then, then)); return path
put('Documents/Family budget 2026.xlsx', 9); put('Documents/old Budget.xlsx', 400); put('projects/budget.py', 1, 'Family monthly budget'); put('.cache/budget.tmp')
put('Videos/a.MP4'); put('Videos/b.mkv', 50); mine = put('Documents/budget opened.ods', 300)
put('.local/share/recently-used.xbel', 0, '<?xml version="1.0"?><xbel version="1.0"><bookmark href="file://%s" visited="2026-12-20T10:00:00Z"/></xbel>' % mine.replace(' ', '%20'))
code = base64.b64decode('${source}').decode()
space = {'__name__': 'helper', '__file__': 'unix.py'}
exec(compile(code[:code.rindex('main()')], 'unix.py', 'exec'), space)
act = next(v for v in space.values() if 'duplicates' in getattr(getattr(v, '__code__', None), 'co_consts', ()))
def ask(**q):
    r = act('search', dict(q, path='~')); return {'found': [os.path.basename(m['path']) for m in r['matches']], 'complete': r['complete'], 'note': r.get('note', '')}
print(json.dumps({'word': ask(name='budget'), 'all': ask(name='budget', all=True), 'kinds': ask(name='*.{mp4,mkv}'), 'age': ask(name='*.{mp4,mkv}', days=10), 'none': ask(name='nothere'), 'text': ask(text='monthly budget')}))
`;
  const ran = spawnSync(linux[0]!, linux.slice(1), { input: program, encoding: 'utf8', timeout: 60_000 });
  const r = JSON.parse(ran.stdout.trim().split('\n').at(-1) || '{}');
  assert.deepEqual(r.word.found, ['budget opened.ods', 'Family budget 2026.xlsx', 'old Budget.xlsx'], ran.stderr);
  assert.equal(r.word.complete, false);
  assert.equal(r.all.found.length, 5);
  assert.equal(r.all.complete, true);
  assert.deepEqual(r.kinds.found, ['a.MP4', 'b.mkv']);
  assert.deepEqual(r.age.found, ['a.MP4']);
  assert.deepEqual(r.none.found, []);
  assert.match(r.none.note, /^Nothing in .* without hidden and program folders.*all: true/);
  assert.deepEqual(r.text.found, ['budget.py']);
});

const project = { 'index.html': '<h1>Corner Bakery</h1>', 'style.css': 'h1{color:brown}', 'config.py': 'API_KEY = "abc123"\nport = 8000', 'photo.jpg': 'not text', 'data.json': '{"a":1}' };
const texts = { 'index.html': project['index.html'], 'style.css': project['style.css'], 'config.py': 'API_KEY = [hidden]\nport = 8000' };

test('Mac and Linux: a small project is listed with the text of its code, keys hidden; a large one with names only', { skip: !hasLinux }, () => {
  const program = `
import base64, json, os, tempfile
code = base64.b64decode('${Buffer.from(readFileSync(helper('unix.py'))).toString('base64')}').decode()
space = {'__name__': 'helper', '__file__': 'unix.py'}
exec(compile(code[:code.rindex('main()')], 'unix.py', 'exec'), space)
act = next(v for v in space.values() if 'duplicates' in getattr(getattr(v, '__code__', None), 'co_consts', ()))
dir = tempfile.mkdtemp()
for name, text in json.loads(base64.b64decode('${Buffer.from(JSON.stringify(project)).toString('base64')}')).items(): open(os.path.join(dir, name), 'w').write(text)
key = os.path.join(tempfile.mkdtemp(), 'id_rsa'); open(key, 'w').write('private'); os.symlink(key, os.path.join(dir, 'link.js'))
small = act('list', {'path': dir}); open(os.path.join(dir, 'big.js'), 'w').write('x' * 30000); large = act('list', {'path': dir})
print(json.dumps({'texts': small.get('texts'), 'total': small['total'], 'large': large.get('texts')}))
`;
  const ran = spawnSync(linux[0]!, linux.slice(1), { input: program, encoding: 'utf8', timeout: 60_000 });
  assert.deepEqual(JSON.parse(ran.stdout.trim().split('\n').at(-1) || '{}'), { texts, total: 6, large: null }, ran.stderr);
});

test('Windows: a small project is listed with the text of its code, keys hidden; a large one with names only', { skip: process.platform !== 'win32' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'xroga-list-'));
  try {
    for (const [name, text] of Object.entries(project)) writeFileSync(join(dir, name), text);
    const body = `
$ErrorActionPreference='Stop'
$ast=[Management.Automation.Language.Parser]::ParseFile('${helper('windows.ps1').replace(/'/g, "''")}',[ref]$null,[ref]$null)
foreach($f in $ast.FindAll({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst]},$true)){ if($f.Name -in 'Hide-Secrets','Format-Entry'){ Invoke-Expression $f.Extent.Text } }
function Resolve-Safe($p){ if($p -like '*link.js'){ throw 'keys' }; $p }
$clause=$ast.FindAll({param($n) $n -is [Management.Automation.Language.SwitchStatementAst]},$true) | ForEach-Object { $_.Clauses } | Where-Object { $_.Item1.Extent.Text -eq "'list'" } | Select-Object -First 1
$list=[scriptblock]::Create($clause.Item2.Extent.Text.Trim().TrimStart('{').TrimEnd('}'))
$a=@{path='${dir.replace(/'/g, "''")}'}
Set-Content (Join-Path $a.path 'link.js') 'private'; $small=& $list; Set-Content (Join-Path $a.path 'big.js') ('x'*30000); $large=& $list
@{texts=$small.texts;total=$small.total;large=$large.texts} | ConvertTo-Json -Compress -Depth 5`;
    const ran = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', '-'], { input: `& {${body}\n}\n\n`, encoding: 'utf8', timeout: 60_000 });
    assert.deepEqual(JSON.parse(ran.stdout.trim().split('\n').at(-1) || '{}'), { texts, total: 6, large: null }, ran.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a film is judged beside the one it was made from, the same on every system, and only encoders that work are named', { skip: !hasFfmpeg }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'xroga-film-'));
  try {
    const make = (...args: string[]) => assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { cwd: dir }).status, 0);
    make('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=25:d=2,noise=alls=10:allf=t', '-c:v', 'libx264', '-crf', '8', 'before.mp4');
    make('-i', 'before.mp4', '-c:v', 'libx264', '-crf', '18', 'good.mp4');
    make('-i', 'before.mp4', '-c:v', 'libx264', '-crf', '48', 'poor.mp4');
    make('-i', 'before.mp4', '-t', '1', '-c:v', 'libx264', 'short.mp4');
    const checkers = [['python', '-B', helper('mediacheck.py')], ...(process.platform === 'win32' ? [['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', helper('mediacheck.ps1')]] : [])];
    const scores = checkers.filter(([program]) => spawnSync(program!, ['--version']).status === 0 || program === 'powershell').map(([program, ...rest]) => {
      const say = (...args: string[]) => spawnSync(program!, [...rest, ...args], { cwd: dir, encoding: 'utf8' }).stdout;
      const score = (name: string) => { const text = say(name, 'before.mp4'); return Number(/(?:quality beside before\.mp4: |films are )([\d.]+)/.exec(text)?.[1] ?? assert.fail(text)); };
      const good = score('good.mp4'); const poor = score('poor.mp4');
      assert.ok(good > poor + 10, `${program}: ${good} and ${poor}`);
      assert.match(say('short.mp4', 'before.mp4'), /CHECK not the same length/);
      assert.match(say('encoders'), /CHECK hardware video encoders that work here: \S+/);
      return good;
    });
    if (scores.length === 2) assert.ok(Math.abs(scores[0]! - scores[1]!) < 0.5, scores.join(' and '));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
