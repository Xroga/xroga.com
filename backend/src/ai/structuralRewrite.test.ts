import assert from 'node:assert/strict';
import test from 'node:test';
import { readRules, rewrite, rewriteFiles } from './structuralRewrite.js';

const run = (content: string, search: string, replace: string, path = 'a.ts') => {
  const done = rewrite(content, path, { search, replace });
  if ('problem' in done) throw new Error(done.problem);
  return done;
};

test('a rule changes every place of the same shape, however it is spaced', () => {
  const source = 'fetchUser(id, { cache: true });\nconst a = fetchUser(\n  other.id,\n  options(1, 2),\n);\n';
  const done = run(source, 'fetchUser($ID, $OPTIONS)', 'users.get({ id: $ID, ...$OPTIONS })');
  assert.equal(done.content, 'users.get({ id: id, ...{ cache: true } });\nconst a = fetchUser(\n  other.id,\n  options(1, 2),\n);\n');
  // A trailing comma is part of the shape, so the rule that allows more arguments takes both.
  assert.equal(run(source, 'fetchUser($ID, $$$REST)', 'users.get($ID, $$$REST)').count, 2);
});

test('strings, comments, declarations and other objects’ methods are not touched', () => {
  const source = [
    '// log(old) stays', "const text = 'log(old)';", 'const t = `log(old) ${log(1)}`;', 'function log(value) { return value; }',
    'class A { log(value) { } }', 'other.log(3);', 'const re = /log(x)/;', 'log(4);', 'if (log(5)) { go(); }',
  ].join('\n');
  const done = run(source, 'log($A)', 'logger.info($A)');
  assert.equal(done.count, 2);
  assert.ok(done.content.includes('logger.info(4);') && done.content.includes('if (logger.info(5)) {'));
  assert.ok(done.content.startsWith(source.split('\n').slice(0, 7).join('\n')));
});

test('a place inside a changed place is changed once, and never twice', () => {
  assert.equal(run('wrap(wrap(x), y);', 'wrap($$$A)', 'wrap(ctx, $$$A)').content, 'wrap(ctx, wrap(ctx, x), y);');
});

test('no captured arguments leaves no stray comma', () => {
  assert.equal(run('make();', 'make($$$A)', 'make(ctx, $$$A)').content, 'make(ctx);');
  assert.equal(run('make();', 'make($$$A)', 'make($$$A, ctx)').content, 'make(ctx);');
});

test('the same placeholder twice must be the same code', () => {
  const done = run('a.b && a.b.c;\na.b && a.x.c;', '$A && $A.c', '$A?.c');
  assert.equal(done.content, 'a.b?.c;\na.b && a.x.c;');
});

test('a leading placeholder takes the whole value it stands for, and not part of a sum', () => {
  assert.equal(run('x = a.b(1).old(2);', '$O.old($$$A)', '$O.fresh($$$A)').content, 'x = a.b(1).fresh(2);');
  assert.equal(run('if (n - m === null) {}\nif (m === null) {}', '$A === null', 'isNull($A)').content, 'if (n - m === null) {}\nif (isNull(m)) {}');
});

test('a placeholder never runs into the next statement', () => {
  const source = 'let first\nlet second = old;\nlet third = old;';
  assert.equal(run(source, 'let $X = old;', 'let $X = fresh;').content, 'let first\nlet second = fresh;\nlet third = fresh;');
});

test('JSX, Python, CSS and SQL are matched by their own rules', () => {
  assert.equal(run('<p>Don’t it\'s</p>\n<Old onClick={() => go(1)} a="b">x</Old>', '<Old $$$P>', '<New $$$P>', 'a.tsx').content, '<p>Don’t it\'s</p>\n<New onClick={() => go(1)} a="b">x</Old>');
  assert.equal(run('# print(x)\nprint(x)\nif ok(a):\n  pass', 'print($A)', 'log.info($A)', 'a.py').content, '# print(x)\nlog.info(x)\nif ok(a):\n  pass');
  assert.equal(run('a { color: var(--old); }', 'var(--old)', 'var(--ink)', 'a.css').content, 'a { color: var(--ink); }');
  assert.equal(run("select ifnull(a, 0) -- ifnull(b, 0)\nfrom t", 'ifnull($A, $B)', 'coalesce($A, $B)', 'a.sql').content, 'select coalesce(a, 0) -- ifnull(b, 0)\nfrom t');
});

test('several lines keep the indent of the place, and Windows line endings outside it stay', () => {
  assert.equal(run('function a() {\n    go(x);\n}', 'go($A);', 'if ($A) {\n  go($A);\n}').content, 'function a() {\n    if (x) {\n      go(x);\n    }\n}');
  assert.equal(run('go(1);\r\nstay();\r\n', 'go($A)', 'run($A)').content, 'run(1);\r\nstay();\r\n');
});

test('a comment that would be lost stops that place and is told', () => {
  const done = run('go(1 /* kept */);\ngo(/* why */ 2);', 'go($A)', 'run($A)');
  assert.equal(done.count, 0);
  assert.equal(done.left.length, 2);
  assert.match(done.left[0]!, /line 1 .*comment/);
});

test('a rule that cannot be used, or a broken file, is refused in plain words', () => {
  for (const [search, replace, why] of [['return $X', 'x', /ends with a placeholder/], ['$A', 'x', /only placeholders/], ['go($A)', 'run($B)', /does not capture/], ['go($A', 'x', /do not pair/], ['', 'x', /empty/]] as const) {
    const done = rewrite('go(1)', 'a.ts', { search, replace });
    assert.ok('problem' in done && why.test(done.problem), search);
  }
  const broken = run('go(1); }', 'go($A)', 'run($A)');
  assert.equal(broken.content, 'go(1); }');
  assert.equal(broken.left.length, 1);
});

test('many files are changed in order, and a rule that fits nowhere counts nothing', () => {
  const done = rewriteFiles({ 'a.ts': 'one(1);', 'b.js': 'one(2);', 'notes.md': 'one(3)' }, [{ search: 'one($A)', replace: 'two($A)' }, { search: 'two($A)', replace: 'three($A)' }, { search: 'none($A)', replace: 'x($A)' }]);
  assert.deepEqual(done.changed, { 'a.ts': 'three(1);', 'b.js': 'three(2);' });
  assert.deepEqual(done.counts, [2, 2, 0]);
});

test('a large file is searched quickly', () => {
  const source = Array.from({ length: 20_000 }, (_, i) => `call${i % 7}(value${i}, { deep: [1, 2, { x: ${i} }] });`).join('\n');
  const began = performance.now();
  const done = run(source, 'call3($A, $$$REST)', 'fresh($A, $$$REST)');
  assert.equal(done.count, 2_857);
  assert.ok(performance.now() - began < 10_000);
});

test('a rule holds only where its conditions do: inside, not inside, has, and what a placeholder is', () => {
  const source = "useEffect(() => { track(user); }, []);\nfunction save() { track(user); track('x', 1); }\nrun(track(a.b));\n";
  const apply = (...only: string[]) => { const done = rewrite(source, 'a.ts', { search: 'track($A, $$$R)', replace: 'log($A, $$$R)', only }) as { content: string }; return done.content; };
  const one = (...only: string[]) => { const done = rewrite(source, 'a.ts', { search: 'track($A)', replace: 'log($A)', only }); assert.ok('content' in done, JSON.stringify(done)); return done.content.split('\n').map((line) => (line.match(/log\(/g) ?? []).length).join(''); };
  assert.equal(one(), '1110');
  assert.equal(one('inside: useEffect($$$X)'), '1000');
  assert.equal(one('not inside: useEffect($$$X)'), '0110');
  assert.equal(one('not inside: useEffect($$$X)', 'inside: function $N($$$P) { $$$B }'), '0100');
  assert.equal(one('has: $O.b'), '0010');
  assert.equal(one('where $A is name'), '1100');
  assert.equal(one('where $A is not "user"'), '0010');
  assert.match(apply('where $A is string'), /log\('x', 1\)/);
  for (const bad of ['where $B is name', 'where $A is odd', 'near: x', 'inside: f(']) assert.ok('problem' in rewrite(source, 'a.ts', { search: 'track($A)', replace: 'log($A)', only: [bad] }), bad);
});

test('the lines before each edit of a rewrite block are its conditions, and only its own', () => {
  const body = 'inside: useEffect($$$X)\nwhere $A is name\n<<<<<<< SEARCH\na($A)\n=======\nb($A)\n>>>>>>> REPLACE\n\n<<<<<<< SEARCH\nc()\n=======\nd()\n>>>>>>> REPLACE\n';
  assert.deepEqual(readRules(body), [{ search: 'a($A)', replace: 'b($A)', only: ['inside: useEffect($$$X)', 'where $A is name'] }, { search: 'c()', replace: 'd()' }]);
});

test('a captured name can be written another way, and several lines move to where they now stand', () => {
  const rule = (block: string) => readRules(block)![0]!;
  const named = rewrite('flag("dark-mode", isDarkMode);\n', 'a.ts', rule('let $K = constant $B\nlet $T = text $A\n<<<<<<< SEARCH\nflag($A, $B);\n=======\nflags.$K = `$T`;\n>>>>>>> REPLACE\n'));
  assert.ok('content' in named);
  assert.equal(named.content, 'flags.IS_DARK_MODE = `dark-mode`;\n');
  const moved = rewrite('  run(() => {\n    a();\n  });\n', 'a.ts', rule('<<<<<<< SEARCH\nrun($F);\n=======\nif (ready) {\n  start($F);\n}\n>>>>>>> REPLACE\n'));
  assert.ok('content' in moved);
  assert.equal(moved.content, '  if (ready) {\n    start(() => {\n      a();\n    });\n  }\n');
  const text = rewrite('  run(`\n  x`);\n', 'a.ts', rule('<<<<<<< SEARCH\nrun($F);\n=======\nif (r) {\n  go($F);\n}\n>>>>>>> REPLACE\n'));
  assert.ok('content' in text && text.content.includes('`\n  x`'));
  const wrong = rewrite('f(a);', 'a.ts', rule('let $B = shouting $A\n<<<<<<< SEARCH\nf($A);\n=======\n$B;\n>>>>>>> REPLACE\n'));
  assert.ok('problem' in wrong && /not understood/.test(wrong.problem));
});

test('what is taken out of a list leaves no hole, and a line it stood on alone goes with it', () => {
  const out = (source: string, search: string, path = 'a.ts') => { const done = rewrite(source, path, { search, replace: '' }); assert.ok('content' in done); return done.content; };
  assert.equal(out('[old(), 1]; [1, old(), 2]; [1, old()]; [old()]; [old(), old()]; f(a, old());', 'old()'), '[1]; [1, 2]; [1]; []; []; f(a);');
  assert.equal(out('[1, old(), old()]', 'old()'), '[1]');
  assert.equal(out('const z = [\n  one,\n  old(),\n  two,\n  old()\n];\n', 'old()'), 'const z = [\n  one,\n  two\n];\n');
  assert.equal(out('a();\n  old();\nb();\n', 'old();'), 'a();\nb();\n');
  assert.equal(out('x = (1, old())\n', 'old()', 'a.py'), 'x = (1,)\n');
  assert.equal(out('if (a) old(); else b();', 'old();'), 'if (a)  else b();');
});

test('a file that is one long line, or nested without end, does not hold up the server', () => {
  const started = performance.now();
  const long = rewrite('[' + 'old(), '.repeat(20_000) + '1]', 'a.ts', { search: 'old()', replace: '' });
  assert.ok('content' in long && long.content === '[1]');
  assert.ok(performance.now() - started < 15_000, 'it once took minutes');
  const deep = rewrite('f('.repeat(20_000) + '1' + ')'.repeat(20_000), 'a.ts', { search: 'f($A)', replace: 'g($A)' });
  assert.ok('left' in deep && /nested too deeply/.test(deep.left[0]!));
});
