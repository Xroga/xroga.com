import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeDatabase, groupedAdvice, isDatabaseLine, tablesOnly } from './databaseLook.js';

const lint = (name: string, level: string, table: string) => ({ name, level, title: name, description: 'why', remediation: 'https://supabase.com/docs/x', cache_key: table, metadata: { schema: 'public', name: table } });

test('one advice about many tables is told once, the worst first', () => {
  const said = groupedAdvice([lint('unused_index', 'INFO', 'a'), lint('rls_disabled', 'ERROR', 'orders'), lint('rls_disabled', 'ERROR', 'users')]);
  assert.equal(said.length, 2);
  assert.match(said[0]!, /^- ERROR: rls_disabled \(public\.orders, public\.users\)\. why https/);
  assert.deepEqual(groupedAdvice({ odd: 1 }), []);
});

test('what could not be read is never told as fine', async () => {
  const said = await describeDatabase({ functions: async () => [{ slug: 'send-mail', status: 'ACTIVE', verify_jwt: false }], types: async () => 'export type Database = { orders: 1 }\ntype DefaultSchema = helper', advice: async (kind) => { if (kind === 'security') throw new Error('403'); return []; } });
  assert.match(said, /orders: 1/);
  assert.match(said, /- send-mail \(anyone may call it/);
  assert.doesNotMatch(said, /helper/);
  assert.match(said, /Security advice could not be read/);
  assert.match(said, /no speed advice/);
});

test('only a line that asks for the database is one', () => {
  assert.deepEqual(['database', 'database: orders', 'Database tables', 'databases-js hooks', 'pg database'].map(isDatabaseLine), [true, true, true, false, false]);
  assert.equal(tablesOnly('a\nexport type Tables<x> = 1'), 'a');
});

test('errors of the project are told once each, without the addresses of its users, and what was not read is said', async () => {
  const { describeErrors } = await import('./databaseLook.js');
  const said = await describeErrors({ health: async () => [{ name: 'log_auth_error_rate_high', level: 'WARN', title: 'Sign-in fails often', description: 'why' }, { name: 'advisor_check_unavailable', level: 'INFO', title: 'x' }], errors: async (from) => {
    if (from === 'signin') return [{ timestamp: 1766480000000000, event_message: `POST /token?${'x'} key sk_li${'ve_'}${'a1B2c3D4'.repeat(4)}` }];
    if (from === 'functions') throw new Error('403');
    return from === 'api' ? [] : [{ timestamp: 1766480000000000, event_message: 'duplicate key 12 for ana@site.com from 10.0.0.1' }, { timestamp: 1766470000000000, event_message: 'duplicate key 13 for ana@site.com from 10.0.0.1' }];
  } });
  assert.match(said, /duplicate key 12 for \[email\] from \[address\] \(2 times, last 2025-/);
  assert.match(said, /edge functions could not be read[\s\S]*No errors from calls to its API/);
  assert.match(said, /sign-in, newest first:\n- \(an error whose text holds a key/);
  assert.match(said, /health check says:\n- WARN: Sign-in fails often/);
  assert.doesNotMatch(said, /a1B2c3D4/);
  const none = await describeErrors({ errors: async () => [], health: async () => { throw new Error('403'); } });
  assert.match(none, /health check could not be read/);
});

test('the file buckets and the changes made so far are told, and not read is not told as none', async () => {
  const base = { functions: async () => [], types: async () => '', advice: async () => [] };
  const said = await describeDatabase({ ...base, buckets: async () => [{ id: 'avatars', public: true }, { id: 'invoices', public: false }], migrations: async () => [{ version: '1', name: 'first' }, { version: '2', name: 'orders' }] });
  assert.match(said, /- avatars \(public:[^\n]*\n- invoices \(private:/);
  assert.match(said, /- 2 orders\n- 1 first/);
  assert.match(await describeDatabase({ ...base, buckets: async () => { throw new Error('403'); }, migrations: async () => [] }), /buckets could not be read[\s\S]*No migrations are recorded/);
});
