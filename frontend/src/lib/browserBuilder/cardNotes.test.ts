import assert from 'node:assert/strict';
import test from 'node:test';
import { changedFiles, closingSummary, doingNow, firstSentence, phaseWhy } from './cardNotes';
import { newBuildSession, type BuildSession } from './loop';

const base = { ...newBuildSession('a', 'a calculator'), files: { 'index.html': '<p>', 'app.js': 'x' }, base: { 'app.js': 'x' } };

test('only files that differ from the build being changed count as written', () => {
  assert.deepEqual(changedFiles(base), ['index.html']);
});

test('planning says nothing, because no event has happened yet', () => {
  assert.equal(phaseWhy({ ...base, status: 'planning' }, true), undefined);
  assert.equal(phaseWhy({ ...base, status: 'writing', writing: ['index.html'] }, false), undefined);
});

test('the writing line names the file the model has started and the step it is for', () => {
  const line = phaseWhy({ ...base, status: 'writing', writing: ['a.js', 'index.html'], plan: [{ id: 's', title: 'Digit buttons', status: 'active' }] }, true)!;
  assert.match(line, /Writing index\.html, for “Digit buttons”/);
  assert.equal(phaseWhy({ ...base, status: 'writing' }, true), undefined);
});

test('the checking line quotes the model\'s own report and the checks done so far', () => {
  const line = phaseWhy({ ...base, status: 'checking', report: 'You now have a calculator. It has ten buttons.', check: { failures: [], checked: ['Opened the page'], unchecked: [] } }, true)!;
  assert.match(line, /confirm what the model reported: “You now have a calculator\.”/);
  assert.match(line, /1 check done so far/);
  assert.doesNotMatch(phaseWhy({ ...base, status: 'checking' }, true)!, /reported/);
});

test('the repair line is the real failure in plain words, never the page dump', () => {
  const session = { ...base, status: 'repairing' as const, check: { failures: ['On screen when it failed: h1 “Tip”', 'Uncaught TypeError: x is null'], checked: [], unchecked: [] } };
  const line = phaseWhy(session, true)!;
  assert.match(line, /^Fixing what the last run showed: The app hit a coding error/);
  assert.doesNotMatch(line, /On screen/);
  assert.equal(phaseWhy({ ...session, check: { failures: ['On screen when it failed: h1'], checked: [], unchecked: [] } }, true), undefined);
});

test('a long sentence is cut at a word', () => {
  const cut = firstSentence('word '.repeat(60), 40)!;
  assert.ok(cut.length <= 41 && cut.endsWith('…'));
  assert.equal(firstSentence('  ', 40), undefined);
});

test('the closing line holds only counts that happened', () => {
  const done = { ...base, status: 'done' as const, repairs: 2, check: { failures: [], checked: ['a', 'b', 'c'], unchecked: [] } };
  assert.equal(closingSummary(done, 94_000), 'Wrote 1 file, ran 3 checks, repaired 2 times, took 1m 34s.');
  assert.equal(closingSummary({ ...done, repairs: 1 }, 42_000), 'Wrote 1 file, ran 3 checks, repaired once, took 42s.');
  assert.equal(closingSummary({ ...done, repairs: 0, check: undefined }), 'Wrote 1 file.');
  assert.equal(closingSummary(newBuildSession('b', 'x')), undefined);
});

test('before any file starts, the card says what the server really reported about the thinking', () => {
  const session = { ...newBuildSession('x', 'advanced dashboard'), status: 'writing', plan: [], reasoning: { effort: 'high', characters: 12345 } } as BuildSession;
  const said = phaseWhy(session, true) ?? '';
  assert.match(said, /high effort/);
  assert.match(said, /12,345 characters/);
  assert.equal(phaseWhy({ ...session, reasoning: undefined }, true), undefined);
});

test('the live headline names the real file, step and counts', () => {
  const base = { request: 'a  furniture shop', plan: [{ id: 'a', title: 'Showroom', status: 'done' }, { id: 'b', title: 'Cart', status: 'active' }], files: { 'index.html': 'x' } };
  const at = (more: object) => doingNow({ ...base, ...more } as unknown as BuildSession);
  assert.equal(at({ status: 'planning' }), 'Planning: a furniture shop');
  assert.equal(at({ status: 'writing', writing: ['cart.js'] }), 'Writing cart.js · 1 file so far');
  assert.equal(at({ status: 'writing' }), 'Step 2 of 2: Cart');
  assert.equal(at({ status: 'checking' }), 'Testing 1 file just written in your browser');
  assert.equal(at({ status: 'repairing', check: { failures: ['boom'], checked: [] } }), 'Fixing 1 problem the test found');
  assert.equal(at({ status: 'done' }), undefined);
});

test('while it writes, the second line says which step the file is for and repeats no stock sentence', () => {
  const writing = { ...base, status: 'writing' as const, writing: ['cart.js'] };
  assert.equal(phaseWhy({ ...writing, plan: [{ id: 's', title: 'Cart', status: 'active' }] }, true), 'Writing cart.js, for “Cart”.');
  assert.equal(phaseWhy({ ...writing, plan: [{ id: 's', title: 'Cart, saved.', status: 'active' }] }, true), 'Writing cart.js, for “Cart, saved”.');
  assert.equal(phaseWhy({ ...writing, plan: [] }, true), undefined);
});
