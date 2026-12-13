import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameRoutine, routineFor, saveRoutine } from './routines';
import { unread } from './proof';

const memory = () => { const data = new Map<string, string>(); return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) } as unknown as Storage; };
const ran = (tool: string, args: Record<string, unknown>, result = '{"ok":true}') => ({ tool, args, result });

test('a saved job runs again with the new values', () => {
  const store = memory();
  const turns = [ran('write', { path: '~/Documents/note-12.txt', text: 'Invoice 12 for "Ali Traders"' }), ran('read', { path: '~/Documents/note-12.txt' })];
  assert.ok(saveRoutine('make the invoice note number 12 for "Ali Traders" please', turns, store));
  const steps = routineFor('make the invoice note number 47 for "Sara & Co" please', store)!;
  assert.equal(steps[0]!.args.path, '~/Documents/note-47.txt');
  assert.equal(steps[0]!.args.text, 'Invoice 47 for "Sara & Co"');
  assert.equal(routineFor('delete the invoice note number 47 for "Sara & Co" please', store), undefined);
  assert.equal(routineFor('make the invoice note number x for "Sara" please', store), undefined);
});

test('a value that is only part of another number is left alone', () => {
  const store = memory();
  assert.ok(saveRoutine('copy the report number 12 into the archive folder', [ran('copy', { from: '~/r/12.txt', to: '~/a/2012-12.txt' })], store));
  assert.deepEqual(routineFor('copy the report number 30 into the archive folder', store)![0]!.args, { from: '~/r/30.txt', to: '~/a/2012-30.txt' });
});

test('typing that was never read back is noticed', () => {
  assert.equal(unread([ran('type', { text: 'a' })]), true);
  assert.equal(unread([ran('type', { text: 'a' }), ran('screen', {})]), false);
  assert.equal(unread([ran('type', { text: 'a' }, '{"verified":true}')]), false);
  assert.equal(unread([ran('write', { path: 'a' })]), false);
});

test('a finished job can be saved under a name and run by it', () => {
  const store = memory();
  assert.match(nameRoutine('save this as morning setup', store)!, /no finished job/);
  assert.ok(saveRoutine('open the calculator and the notes app', [ran('open', { target: 'calc' })], store));
  assert.match(nameRoutine('Save this as Morning setup.', store)!, /run Morning setup/);
  assert.equal(routineFor('run morning setup', store)![0]!.args.target, 'calc');
  assert.equal(routineFor('run my morning setup routine', store)!.length, 1);
  assert.equal(routineFor('delete morning setup', store), undefined);
  assert.equal(nameRoutine('save this file as report.txt on the desktop', store), undefined);
});
