import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkFromReport, missingFiles, pageFromFiles } from './browserCheck';
import { newBuildSession } from './loop';
import { modelSteps } from './modelSteps';
import { loadSessions, saveSession } from './sessionStore';

test('the page is run with its own files put inside it, and outside addresses kept', () => {
  const page = pageFromFiles({
    'index.html': '<link rel="stylesheet" href="styles.css"><link href="https://fonts.example.com/a.css" rel="stylesheet"><p>x</p><script src="script.js"></script>',
    'styles.css': 'p{}', 'script.js': 'a()', 'more.js': 'b()', 'tests.html': '<p>no</p>',
  })!;
  assert.doesNotMatch(page.html, /styles\.css|script\.js/);
  assert.match(page.html, /fonts\.example\.com/);
  assert.equal(page.css, 'p{}');
  assert.equal(page.js, 'b()\n;\na()');
  assert.equal(pageFromFiles({ 'script.js': 'a()' }), undefined);
});

test('errors fail the build and untried things are named, never claimed', () => {
  const result = checkFromReport({ pressed: 3, failed: [{ name: 'Start', error: 'boom' }], quiet: ['Help'], loadErrors: ['x is not defined'] });
  assert.deepEqual(result.failures, ['While the page opened: x is not defined', 'Using “Start” raised: boom']);
  assert.ok(result.unchecked.some(item => /Help/.test(item)) && result.unchecked.some(item => /screenshot/.test(item)));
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
