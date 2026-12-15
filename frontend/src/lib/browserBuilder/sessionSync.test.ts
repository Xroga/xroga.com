import assert from 'node:assert/strict';
import test from 'node:test';
import { adoptRemote, loadSessions, saveSession, setSessionSink } from './sessionStore';
import type { BuildSession } from './loop';

const store = () => { const data = new Map<string, string>(); return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } }; };
const make = (id: string, status: BuildSession['status']): BuildSession => ({ id, request: 'r ' + id, status, plan: [], files: { 'a.txt': id }, repairs: 0, seen: [] });

test('a build from another device appears here, newest first, and one still running waits for the reader', () => {
  const here = store();
  saveSession(here, 'me', make('local', 'done'));
  const added = adoptRemote(here, 'me', [make('new', 'done'), make('mid', 'writing'), make('local', 'done')]);
  assert.equal(added, 2);
  const all = loadSessions(here, 'me');
  assert.deepEqual(all.map((item) => item.id), ['new', 'mid', 'local']);
  assert.equal(all[1].status, 'needs_reader');
  assert.match(all[1].question ?? '', /another device/);
  assert.deepEqual(all[1].files, { 'a.txt': 'mid' });
});

test('adopting never uploads again and never reads another account', () => {
  const here = store();
  const told: string[] = [];
  setSessionSink((owner, session) => told.push(owner + ':' + session.id));
  saveSession(here, 'me', make('one', 'done'));
  adoptRemote(here, 'me', [make('two', 'done')]);
  setSessionSink(undefined);
  assert.deepEqual(told, ['me:one']);
  assert.deepEqual(loadSessions(here, 'someone-else'), []);
});
