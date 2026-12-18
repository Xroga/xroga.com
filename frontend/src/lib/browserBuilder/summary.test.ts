import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSummary } from './summary';
import { newBuildSession } from './loop';

const done = { ...newBuildSession('a', 'a calculator'), status: 'done' as const, files: { 'index.html': '<p>' },
  plan: [{ id: 'step-0', title: 'Digit buttons', status: 'done' as const }, { id: 'check', title: 'Run it', status: 'done' as const }],
  check: { failures: [], checked: ['Opened the page'], unchecked: ['Sign-in'] } };

test('every build ends with what was done, tested and not checked', () => {
  const text = buildSummary(done);
  for (const part of [/Built 1 file/, /What was done\n- Digit buttons/, /Passed \| Opened the page \|/, /Not checked \| Sign-in \|/]) assert.match(text, part);
  assert.doesNotMatch(text, /Run it/);
  assert.match(buildSummary({ ...done, report: 'You now have a calculator.' }), /^You now have a calculator\.\n\nMade with \[HTML\]\(https:\/\/html\.spec\.whatwg\.org\)\n\n### \{shield-check blue\} Checks\n\| Result \| What \|/);
  assert.match(buildSummary({ ...done, status: 'needs_reader', plan: [{ id: 'step-0', title: 'History', status: 'active' }] }), /Partly done[\s\S]*Not done yet\n- History/);
  assert.match(buildSummary({ ...done, report: "I'll build the shell. Here are the complete files:" }), /^\*\*Built 1 file/);
  assert.match(buildSummary({ ...done, report: 'Here are the complete files:' }), /^\*\*Built 1 file/);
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
