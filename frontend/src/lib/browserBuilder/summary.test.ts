import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSummary } from './summary';
import { newBuildSession } from './loop';

const done = { ...newBuildSession('a', 'a calculator'), status: 'done' as const, files: { 'index.html': '<p>' },
  plan: [{ id: 'step-0', title: 'Digit buttons', status: 'done' as const }, { id: 'check', title: 'Run it', status: 'done' as const }],
  check: { failures: [], checked: ['Opened the page'], unchecked: ['Sign-in'] } };

test('every build ends with what was done, tested and not checked', () => {
  const text = buildSummary(done);
  for (const part of [/Built 1 file/, /What was done\n- Digit buttons/, /Tested\n- Opened the page/, /Not checked\n- Sign-in/]) assert.match(text, part);
  assert.doesNotMatch(text, /Run it/);
  assert.match(buildSummary({ ...done, report: 'You now have a calculator.' }), /^You now have a calculator\.\n\n```stats\n\{files blue\} Files: 1\n[\s\S]*Made with \*\*HTML\*\*\n\n### \{circle-check green\} Tested/);
  assert.match(buildSummary({ ...done, status: 'needs_reader', plan: [{ id: 'step-0', title: 'History', status: 'active' }] }), /Partly done[\s\S]*Not done yet\n- History/);
  assert.match(buildSummary({ ...done, report: "I'll build the shell. Here are the complete files:" }), /^\*\*Built 1 file/);
  assert.match(buildSummary({ ...done, report: 'Here are the complete files:' }), /^\*\*Built 1 file/);
  const broken = buildSummary({ ...done, status: 'needs_reader', check: { failures: ['Uncaught TypeError: x is null'], checked: [], unchecked: [] } });
  assert.match(broken, /not working yet\n- The app hit a coding error[\s\S]*Technical details\n- `TypeError: x is null`[\s\S]*fix the problems/);
  assert.equal(buildSummary(newBuildSession('b', 'x')), '');
});
