import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newWeakSpots, weakSpots } from './weakSpots';

const keys = (name: string, body: string) => weakSpots(name, body).map((spot) => `${spot.key}:${spot.line}`);

test('a value is followed from where a person sends it to where it does harm', () => {
  assert.deepEqual(keys('server.js', "app.get('/x', (req, res) => {\n  const { name } = req.query;\n  const file = path.join(root, name);\n  res.sendFile(file);\n});"), ['path:4']);
  assert.deepEqual(keys('server.ts', "const host = req.body.host as string;\nexec(`ping -c 1 ${host}`);"), ['command:2']);
  assert.deepEqual(keys('api/route.ts', "const { url } = await request.json();\nconst page = await fetch(url);"), ['address:2']);
  assert.deepEqual(keys('main.js', "const q = new URLSearchParams(location.search).get('q');\nbox.innerHTML = `<b>${q}</b>`;"), ['markup:2']);
  assert.deepEqual(keys('Page.jsx', "const [params] = useSearchParams();\nconst note = searchParams.get('note');\nreturn <p dangerouslySetInnerHTML={{ __html: note }} />;"), ['markup:3']);
  assert.deepEqual(keys('login.js', "const next = req.query.next || '/';\nres.redirect(next);"), ['redirect:2']);
  assert.deepEqual(keys('app.py', "name = request.args.get('name')\nreturn render_template_string(f'<h1>{name}</h1>')"), ['markup:2']);
  assert.deepEqual(keys('app.py', "path = request.args['file']\nwith open(path) as f:\n    pass"), ['path:2']);
  assert.deepEqual(keys('run.py', "cmd = request.form['cmd']\nsubprocess.run(cmd, shell=True)"), ['command:2']);
  assert.deepEqual(keys('users.js', 'await User.create(req.body);\nawait db.user.update({ where: { id }, data: req.body });\nconst rows = await Item.find(req.query);'), ['fields:1', 'fields:2', 'query:3']);
});

test('values that are checked, turned into numbers or shown as text are left alone', () => {
  for (const body of [
    "const id = Number(req.params.id);\nfs.readFileSync(`./data/${id}.json`);",
    "const page = req.query.page;\nif (!PAGES.includes(page)) return res.status(404).end();\nres.sendFile(path.join(root, page));",
    "const next = req.query.next;\nif (!next.startsWith('/') || next.startsWith('//')) return;\nres.redirect(next);",
    "const city = req.query.city;\nconst r = await fetch(`https://api.weather.test/v1?city=${city}`);",
    "const url = `https://api.test/a/${req.query.city}`;\nconst r = await fetch(url);",
    "const url = `${API}/a?${new URLSearchParams(location.search)}`;\nconst pool = new Pool({ ssl: { rejectUnauthorized: false } });",
    "const q = new URLSearchParams(location.search).get('q');\nbox.textContent = q;",
    "const q = req.query.q;\nconst found = /^[a-z]+$/.exec(q);\nres.json({ found });",
    "const body = schema.parse(req.body);\nawait User.create(body);",
    "const mine = crypto.createHmac('sha256', secret).update(req.body).digest('hex');",
    "// const x = req.query.x; eval(x)\nconst name = req.body.name;\nconsole.log('exec(name)');",
    "const file = req.query.file;\nconst safe = path.basename(file);\nfs.readFileSync(path.join(root, safe));",
    "const { data } = await request.json();\nconst out = { data: 1 };\nlocation.href = '/done';",
  ]) assert.deepEqual(keys('server.js', body), [], body);
});

test('protections turned off in code are found', () => {
  assert.deepEqual(keys('a.js', "app.use(cors({ origin: true, credentials: true }));"), ['cors:1']);
  assert.deepEqual(keys('a.js', "const token = jwt.sign({ id }, process.env.JWT || 'secret', { expiresIn: '1d' });"), ['token:1']);
  assert.deepEqual(keys('a.js', "const resetToken = Math.random().toString(36);"), ['random:1']);
  assert.deepEqual(keys('a.js', "const hash = createHash('sha256').update(password).digest('hex');"), ['hash:1']);
  assert.deepEqual(keys('a.py', "app.run(host='0.0.0.0', debug=True)"), ['debug:1']);
  assert.deepEqual(keys('a.js', "app.use(cors({ origin: 'https://a.test', credentials: true }));\nconst x = Math.random() * 10;\nconst token = crypto.randomUUID();\njwt.sign({ id }, process.env.JWT_SECRET);"), []);
});

test('settings files: images, workflows, containers and cloud', () => {
  assert.deepEqual(keys('Dockerfile', 'FROM node\nWORKDIR /app\nCOPY .env .\nENV API_KEY=abcd1234\nCMD ["node","a.js"]').sort(), ['root:1', 'secret:3', 'secret:4', 'version:1']);
  assert.deepEqual(keys('Dockerfile', 'FROM node:22-slim AS build\nRUN npm ci\nFROM build\nARG VERSION=1\nENV API_KEY=\nUSER node\nCMD ["node","a.js"]'), []);
  assert.deepEqual(keys('.github/workflows/ci.yml', 'on: pull_request\njobs:\n  a:\n    steps:\n      - run: |\n          echo "${{ github.event.pull_request.title }}"\n      - uses: x/y@v1\n        with:\n          title: ${{ github.event.pull_request.title }}\n'), ['command:6']);
  assert.deepEqual(keys('.github/workflows/ci.yml', 'on: pull_request_target\njobs:\n  a:\n    steps:\n      - uses: actions/checkout@v4\n        with:\n          ref: ${{ github.event.pull_request.head.sha }}\n'), ['trust:1']);
  assert.deepEqual(keys('compose.yml', 'services:\n  db:\n    image: postgres:16\n    ports:\n      - "5432:5432"\n  x:\n    privileged: true\n').sort(), ['port:5', 'rights:7']);
  assert.deepEqual(keys('main.tf', 'resource "aws_security_group" "a" {\n  ingress {\n    from_port = 22\n    cidr_blocks = ["0.0.0.0/0"]\n  }\n}'), ['port:2']);
});

test('only what a change brings in is reported', () => {
  const old = "const a = req.query.a;\nres.redirect(a);";
  assert.deepEqual(newWeakSpots({ 'a.js': `${old}\n// more` }, { 'a.js': old }), []);
  const now = newWeakSpots({ 'a.js': `${old}\nconst b = req.query.b;\nexec(b);` }, { 'a.js': old });
  assert.equal(now.length, 1);
  assert.match(now[0]!, /^a\.js \(line 4\) runs a command/);
});
