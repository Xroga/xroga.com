import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkFromReport, localName, missingFiles, sitePage, sitePages } from './browserCheck';
import { newBuildSession, runBuild } from './loop';
import { modelSteps } from './modelSteps';
import { loadSessions, saveSession } from './sessionStore';

test('a page is shown as it was written, with its own files put where it links them', () => {
  const page = sitePage({
    'index.html': '<!DOCTYPE html><html lang="ur" dir="rtl"><head><link href="https://fonts.example.com/a.css" rel="stylesheet"><style>.a{}</style><link rel="stylesheet" href="./styles.css?v=1"><script defer src="late.js"></script></head><body class="dark"><p>x</p><script src="script.js"></script></body></html>',
    'styles.css': 'p{content:"$&"}', 'script.js': 'a("</script>")', 'late.js': 'l()', 'more.js': 'b()', 'xroga.test.js': 'check()',
  })!;
  assert.match(page, /<html lang="ur" dir="rtl">/);
  assert.match(page, /<body class="dark">/);
  assert.match(page, /fonts\.example\.com[\s\S]*\.a\{\}[\s\S]*p\{content:"\$&"\}/);
  assert.doesNotMatch(page, /href="\.\/styles|src="|check\(\)/);
  assert.ok(page.indexOf('<p>x</p>') < page.indexOf('a("<\\/script>")'));
  assert.ok(page.indexOf('a("<\\/script>")') < page.indexOf('l()'), 'a deferred script runs after the page');
  assert.ok(page.indexOf('b()') > page.indexOf('<p>x</p>'), 'a file the only page forgot to link is still run');
  assert.equal(sitePage({ 'script.js': 'a()' }), undefined);
  assert.match(sitePage({ 'index.html': '<p>bare</p>' })!, /<head>[\s\S]*<body>\s*<p>bare<\/p>/);
});

test('each page of a site gets only its own files, and links are resolved from the page they are on', () => {
  const files = { 'index.html': '<head></head><body><script src="home.js"></script></body>', 'shop/list.html': '<head><link rel="stylesheet" href="../styles.css"></head><body>L</body>', 'home.js': 'home()', 'styles.css': 'q{}', 'tests.html': '' };
  assert.deepEqual(sitePages(files), ['index.html', 'shop/list.html']);
  assert.match(sitePage(files)!, /home\(\)/);
  assert.doesNotMatch(sitePage(files, 'shop/list.html')!, /home\(\)/);
  assert.match(sitePage(files, 'shop/list.html')!, /q\{\}/);
  assert.equal(localName('../index.html#top', 'shop/list.html'), 'index.html');
  assert.equal(localName('/', 'shop/list.html'), 'index.html');
  for (const outside of ['https://a.com', '//a.com', 'mailto:a@b.co', '#x']) assert.equal(localName(outside, 'index.html'), undefined);
});

test('errors fail the build and untried things are named, never claimed', () => {
  const result = checkFromReport({ pressed: 3, failed: [{ name: 'Start', error: 'boom' }], quiet: ['Help'], loadErrors: ['x is not defined'] });
  assert.deepEqual(result.failures, ['While the page opened: x is not defined', 'Using “Start” raised: boom', 'Nothing happens when “Help” is used. Make it do what its label says, or remove it.']);
  assert.ok(result.unchecked.some(item => /sign-in and saved data/.test(item)));
  assert.ok(checkFromReport({ pressed: 1, failed: [], quiet: [], loadErrors: [], responded: true, canvas: true }).checked.some(item => /keyboard and the pointer/.test(item)));
  assert.ok(checkFromReport({ pressed: 1, failed: [], quiet: [], loadErrors: [], responded: false, canvas: true }).unchecked.some(item => /canvas cannot be read/.test(item)));
  assert.equal(checkFromReport(undefined).failures.length, 1);
});

test('sessions are kept per account, and the oldest give way when space runs out', () => {
  const data = new Map<string, string>();
  let limit = 10_000;
  const storage = { getItem: (k: string) => data.get(k) ?? null, removeItem: (k: string) => { data.delete(k); },
    setItem: (k: string, v: string) => { if (v.length > limit) throw new Error('full'); data.set(k, v); } };
  saveSession(storage, 'a', newBuildSession('one', 'x'.repeat(200)));
  saveSession(storage, 'a', newBuildSession('two', 'y'));
  assert.deepEqual(loadSessions(storage, 'a').map(item => item.id), ['two', 'one']);
  assert.deepEqual(loadSessions(storage, 'b'), []);
  limit = 300;
  saveSession(storage, 'a', newBuildSession('three', 'z'));
  assert.deepEqual(loadSessions(storage, 'a').map(item => item.id)[0], 'three');
  limit = 1;
  assert.throws(() => saveSession(storage, 'a', newBuildSession('four', 'z')), /no room/);
});

test('model steps send no effort or cost choice and refuse an unusable reply', async () => {
  const sent: Record<string, unknown>[] = [];
  const steps = modelSteps(async body => { sent.push(body); return body.step === 'plan' ? { plan: ['a'] } : {}; }, () => 'id-1');
  assert.deepEqual(await steps.plan('r', 'none'), ['a']);
  await assert.rejects(steps.write('r', ['a'], 'none'), /no files/);
  assert.deepEqual(Object.keys(sent[0]!).sort(), ['attempt', 'request', 'step']);
});

test('a page that points to a file nobody wrote fails, while outside and inline addresses do not', () => {
  const html = '<link rel="stylesheet" href="./styles.css?v=1"><img src="photo.jpg"><a href="#top"></a><a href="mailto:a@b.co"></a><img src="data:image/png;base64,x"><script src="https://cdn.example.com/x.js"></script><script src="script.js"></script>';
  assert.equal(missingFiles({ 'index.html': html }).length, 3);
  assert.deepEqual(missingFiles({ 'index.html': html, 'styles.css': '', 'script.js': '', 'photo.jpg': '' }), []);
});

test('shares are written again once the data one of them asked for has been read', async () => {
  let looked = 0;
  const writes: Array<string | undefined> = [];
  const done = await runBuild({ ...newBuildSession('shop from my sheet', 'r'), status: 'writing', plan: [{ id: 'step-0', title: 'write', status: 'active' }], parts: [['a.js'], ['index.html']], agreement: 'x' }, {
    save: async () => {}, check: async () => ({ failures: [], checked: [], unchecked: [] }), repair: async () => ({}),
    plan: async () => ({ plan: ['write'], parts: [['a.js'], ['index.html']], agreement: 'x' }),
    look: async () => { looked++; return { files: {}, notes: 'Mug, Cap' }; },
    write: async (_r, _p, _e, _s, _b, more) => {
      writes.push(more?.notes);
      if (!more?.notes && more?.part?.first) return { need: { read: [], search: [], web: [], app: ['my products sheet'] } };
      return Object.fromEntries((more?.part?.files ?? []).map((path) => [path, more?.notes ?? 'placeholder']));
    },
  });
  assert.equal(looked, 1);
  assert.deepEqual(done.files, { 'a.js': 'Mug, Cap', 'index.html': 'Mug, Cap' });
});
