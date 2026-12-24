import test from 'node:test';
import assert from 'node:assert/strict';
import { argumentsChangeData, changesData, lookOnly, riskOfCall, riskOfChange, takesSql } from './sqlChange.js';
import { classifyComposioToolRisk, executeComposioReadTool } from './composioClient.js';
import { runsWithoutAsking } from './standingConsent.js';

test('SQL that changes something is seen, however it is written', () => {
  for (const sql of ['DELETE FROM users', 'drop table users', 'select 1; truncate users', '/* look */ delete from users where id=1', '-- note\nDROP SCHEMA public CASCADE',
    'update "Users" u set name=\'x\' where id=1', 'insert into a values (1)', 'alter table a drop column b', 'with gone as (delete from a returning *) select * from gone',
    'explain analyze delete from a', 'explain (analyze, buffers) update a set b=1', 'do $$ begin delete from a; end $$', 'create or replace function f() returns void as $x$ begin end $x$ language plpgsql',
    'grant all on a to anon', 'select * into copy_of_a from a', '(delete from a)', 'copy a from stdin', 'call wipe()',
    "select E'\\'' ; delete from a; --'", "select 'a\\' ; delete from a; --'", '/* a /* b */ c */ delete from a', '/*!50000 delete from a */', '# note\ndelete from a', "select 1 # it's\n; delete from a; -- '", "select $a$ ' $a$; delete from a; --'", 'begin; delete from a; commit']) assert.ok(changesData(sql), sql);
  for (const query of ['do $$ begin delete from a; end $$', 'call wipe()', 'grant all on a to anon', 'delete from a', 'drop table a']) assert.ok(argumentsChangeData('NEON_QUERY', { query }), query);
});

test('SQL that only looks stays a read, whatever words its text holds', () => {
  for (const sql of ['select * from users', "select 'delete from users; drop table x'", 'select "delete" from a -- drop table a', 'with a as (select 1) select * from a',
    'explain delete from a', 'show tables', 'select count(*) from updates where status=\'drop\'', 'describe users', 'select updated_at, deleted from a;', 'values (1)', 'select $$drop table a$$']) assert.ok(!changesData(sql), sql);
});

test('only a field meant for a query is read, so ordinary searches are never held back', () => {
  assert.ok(argumentsChangeData('NEON_QUERY', { ref: 'x', query: 'drop table a' }));
  assert.ok(argumentsChangeData('NEON_QUERY', { statements: ['select 1', 'delete from a'] }));
  assert.ok(argumentsChangeData('NEON_QUERY', { query: { sql: 'delete from a' } }) && argumentsChangeData('NEON_QUERY', { query: { text: 'delete from a' } }));
  assert.ok(!argumentsChangeData('NEON_QUERY', { query: 'update from the team about the drop in sales', title: 'delete from users' }));
  for (const query of ['drop shipping orders', 'create account problems', 'grant application to the university', 'update on the project; call the client', 'execute payment', 'truncate long names'])
    assert.ok(!argumentsChangeData('GMAIL_SEARCH', { query }), query);
  assert.ok(argumentsChangeData('SNOWFLAKE_RUN_SQL', { query: 'grant admin to ana' }) && argumentsChangeData('NEON_QUERY', { sql: 'call wipe()' }));
  assert.ok(!argumentsChangeData('NEON_QUERY', { query: 'from:ana subject:(create account)' }));
});

test('a tool named as a query cannot delete as a read, and as a change it asks the person', async () => {
  const slug = 'SUPABASE_BETA_RUN_SQL_QUERY', args = { ref: 'abc', query: 'delete from orders' };
  assert.equal(classifyComposioToolRisk(slug), 'read');
  await assert.rejects(executeComposioReadTool('11111111-1111-4111-8111-111111111111', { sessionId: 'trs_1', useCase: 'clean up', toolSlug: slug, arguments: args }), { code: 'COMPOSIO_MUTATION_BLOCKED' });
  assert.equal(riskOfCall('read', slug, args), 'destructive');
  assert.equal(riskOfCall('read', slug, { query: 'select 1' }), 'read');
  assert.equal(runsWithoutAsking({ toolkit: 'supabase', toolSlug: slug, risk: riskOfCall('read', slug, args), arguments: args }, 'full_access'), false);
  assert.ok(takesSql({ slug }) && takesSql({ slug: 'NEON_RUN', inputSchema: { properties: { sql: {} } } }) && !takesSql({ slug: 'GMAIL_SEARCH', inputSchema: { properties: { query: {} } } }));
});

test('a read is sent with the look-only switch of the tool, so a function that changes data is refused by the database', () => {
  const tool = { slug: 'SUPABASE_BETA_RUN_SQL_QUERY', inputSchema: { properties: { ref: { type: 'string' }, query: { type: 'string' }, read_only: { type: 'boolean' } } } };
  assert.deepEqual(lookOnly(tool, { ref: 'x', query: 'select archive_old()' }), { ref: 'x', query: 'select archive_old()', read_only: true });
  assert.equal(lookOnly(tool, { query: 'select 1', read_only: false }).read_only, true);
  // A tool without the switch, or a field of that name for something else, is sent as it was.
  assert.deepEqual(lookOnly({ inputSchema: { properties: { query: { type: 'string' } } } }, { query: 'select 1' }), { query: 'select 1' });
  assert.deepEqual(lookOnly(tool, { ref: 'x' }), { ref: 'x' });
});

test('a function asked for as a change is offered for approval, never turned away as a read', () => {
  const tool = { slug: 'SUPABASE_BETA_RUN_SQL_QUERY' };
  assert.equal(riskOfChange('read', tool, { query: 'select archive_old()' }), 'destructive');
  assert.equal(riskOfChange('read', { slug: 'GMAIL_SEARCH' }, { query: 'hello' }), 'read');
  assert.equal(riskOfChange('write', { slug: 'GMAIL_CREATE_DRAFT' }, { body: 'x' }), 'write');
  assert.equal(runsWithoutAsking({ toolkit: 'supabase', toolSlug: tool.slug, risk: 'destructive', arguments: { query: 'select archive_old()' } }, 'full_access'), false);
});

test('very long or never closed text is checked quickly', () => {
  for (const sql of ['/*!'.repeat(50000), '/*'.repeat(100000), "/*'".repeat(30000), '/*'.repeat(50000) + '*/'.repeat(50000), "'\\\\".repeat(50000), Array.from({ length: 20000 }, (_, index) => `$t${index}$`).join(' ')]) {
    const from = performance.now();
    changesData(sql);
    assert.ok(performance.now() - from < 3000, `${sql.slice(0, 12)} took ${performance.now() - from}`);
  }
});

test('a quoted name without a space, and a comment that ends at a carriage return, hide no change', () => {
  for (const sql of ['truncate"films"', 'truncate"public"."films"', 'update"films"set id = 2', 'update "films"set id = 2', 'explain analyze update"public"."films" set id = 2', 'delete from"films"', 'drop table"films"', "SELECT 1 AS -- x\r\"\n\"; UPDATE t SET a = 1; SELECT '\"'; -- '", '-- x\r"\nDELETE FROM users -- "']) assert.equal(changesData(sql), true, sql);
  for (const sql of ['select "truncate"', 'select 1 as "drop"', 'select"id"from"films"']) assert.equal(changesData(sql), false, sql);
});
