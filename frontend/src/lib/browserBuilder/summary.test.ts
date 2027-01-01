import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSummary } from './summary';
import { newBuildSession } from './loop';

const done = { ...newBuildSession('a', 'a calculator'), status: 'done' as const, files: { 'index.html': '<p>' },
  plan: [{ id: 'step-0', title: 'Digit buttons', status: 'done' as const }, { id: 'check', title: 'Run it', status: 'done' as const }],
  check: { failures: [], checked: ['Opened the page'], unchecked: ['Sign-in'] } };

test('every build ends with what was done, tested and not checked', () => {
  const text = buildSummary(done);
  for (const part of [/Built index\.html/, /Passed \| Opened the page \|/, /Not checked \| Sign-in \|/]) assert.match(text, part);
  assert.doesNotMatch(text, /Run it/);
  // The finished plan is already ticked in the card above, so it is not listed a second time.
  assert.doesNotMatch(text, /What was done|Digit buttons/);
  assert.match(buildSummary({ ...done, status: 'stopped' as typeof done.status, check: { failures: ['x'], checked: [], unchecked: [] } }), /Done so far/);
  assert.match(buildSummary({ ...done, report: 'You now have a calculator.' }), /^You now have a calculator\.\n\nMade with \[HTML\]\(https:\/\/html\.spec\.whatwg\.org\)\n\n### \{shield-check blue\} Checks\n\| Result \| What \|/);
  assert.match(buildSummary({ ...done, status: 'needs_reader', plan: [{ id: 'step-0', title: 'History', status: 'active' }] }), /Partly done[\s\S]*Not done yet\n- History/);
  assert.match(buildSummary({ ...done, report: "I'll build the shell. Here are the complete files:" }), /^\*\*Built index\.html/);
  assert.match(buildSummary({ ...done, report: 'Here are the complete files:' }), /^\*\*Built index\.html/);
  const broken = buildSummary({ ...done, status: 'needs_reader', check: { failures: ['Uncaught TypeError: x is null'], checked: [], unchecked: [] } });
  assert.match(broken, /Problem \| The app hit a coding error/);
  assert.doesNotMatch(broken, /fix the problems/);
  assert.equal(buildSummary(newBuildSession('b', 'x')), '');
});

test('any company the files link to is listed as a link, so its logo is drawn', () => {
  const text = buildSummary({ ...done, files: { 'index.html': '<a href="https://www.opentable.com/x">Book</a><script src="https://unpkg.com/a"></script>' } });
  assert.match(text, /Links to \[opentable\.com\]\(https:\/\/opentable\.com\)\n/);
});

test('a Worker with plain SQL is named for what it is, never as Supabase', () => {
  const worker = { ...done, files: { 'wrangler.toml': 'name="x"', 'src/index.ts': "import { Hono } from 'hono';", 'schema.sql': 'create table t(id int);' } };
  const text = buildSummary(worker);
  assert.doesNotMatch(text, /Supabase/);
  for (const name of ['Cloudflare Workers', 'Hono', 'SQL', 'TypeScript']) assert.match(text, new RegExp(name));
});

test('a build that reaches for no outside service does not say that services were not checked', () => {
  const session = { id: 'x', request: 'timer', status: 'done', files: { 'index.html': '<p>hi</p>' }, plan: [], repairs: 0, seen: [], check: { failures: [], checked: ['Opened the page'], unchecked: ['Outside services, sign-in and saved data on a server'] } } as unknown as Parameters<typeof buildSummary>[0];
  assert.doesNotMatch(buildSummary(session), /Outside services/);
  const withFetch = { ...session, files: { 'index.html': '<script>fetch("/api")</script>' } } as typeof session;
  assert.match(buildSummary(withFetch), /Outside services/);
});

test('a page with nothing to press does not claim it tried 0 controls', async () => {
  const { checkFromReport } = await import('./browserCheck');
  const none = checkFromReport({ pressed: 0, failed: [], quiet: [], loadErrors: [], responded: false } as never);
  assert.deepEqual(none.checked, ['Opened the page']);
  assert.ok(checkFromReport({ pressed: 2, failed: [], quiet: [], loadErrors: [], responded: false } as never).checked.includes('Tried 2 controls'));
});

test('a page that only reads public photographs is not called unchecked', () => {
  const session = (body: string) => ({ ...newBuildSession('n', 'a shop site'), status: 'done' as const, files: { 'index.html': body }, check: { failures: [], checked: ['Opened the page'], unchecked: ['Outside services, sign-in and saved data on a server'] } });
  assert.doesNotMatch(buildSummary(session('<script>fetch("https://api.openverse.org/v1/images/?q=shoe")</script><p>Design in Turin</p>')), /Not checked/);
  assert.match(buildSummary(session('<input type="password">')), /Not checked/);
  assert.match(buildSummary(session('<script>fetch("/order", { method: "POST" })</script>')), /Not checked/);
});

test('a refused picture model is said plainly, whatever the model wrote', () => {
  const text = buildSummary({ ...done, report: 'I made six pictures for the page.', noPhotos: true });
  assert.match(text, /No photos were made/);
  assert.doesNotMatch(buildSummary(done), /No photos were made/);
});
