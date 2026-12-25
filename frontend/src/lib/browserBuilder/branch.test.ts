import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sqlBranch } from './sqlBranch';

test('only changed database files of a kind that can be run are tried, earlier ones first', () => {
  const base = { 'supabase/migrations/1.sql': 'create table t(id int);' };
  const plan = sqlBranch({ ...base, 'supabase/migrations/2.sql': 'alter table t add column a int;' }, base)!;
  assert.equal(plan.engine, 'postgres');
  assert.deepEqual([plan.before.map((f) => f[0]), plan.after.map((f) => f[0])], [['supabase/migrations/1.sql'], ['supabase/migrations/2.sql']]);
  assert.equal(sqlBranch(base, base), undefined);
  assert.equal(sqlBranch({ 'schema.sql': 'create table x(id int);' }), undefined);
  assert.equal(sqlBranch({ 'schema.sql': 'create table x(id int);', 'wrangler.toml': '[[d1_databases]]' })!.engine, 'sqlite');
});
