import assert from 'node:assert/strict';
import test from 'node:test';
import { BUCKETS_SQL, databaseProblems, databaseSlowness, HISTORY_SQL, LINKS_SQL, readDatabaseReport, REPORT_QUERIES, REPORT_SQL } from './databaseReport.js';

const ref = 'abcdefghijklmnopqrst';
const table = (name: string, more: object = {}) => ({ name, kind: 'r', rls: true, invoker: false, open: true, columns: [{ name: 'id', type: 'uuid', required: false }], keys: ['PRIMARY KEY (id)'], policies: [{ name: 'own', for: 'SELECT', to: 'authenticated', using: '(auth.uid() = id)', check: null }], ...more });
const base = { tables: [table('orders')], functions: [] as object[], history: true, storage: true };

/** Answers each fixed query with what the test gives it: rows, a status, or a thrown refusal. */
function database(answers: { report?: object | number; history?: unknown[] | number | Error; buckets?: unknown[] | number; links?: unknown[] | number | Error }) {
  const asked: string[] = [];
  const transport = async (_token: string, path: string, init?: RequestInit) => {
    assert.equal(path, `/projects/${ref}/database/query`);
    const { query } = JSON.parse(String(init!.body)) as { query: string };
    asked.push(query);
    const answer = query === REPORT_SQL ? answers.report ?? base : query === HISTORY_SQL ? answers.history ?? [] : query === BUCKETS_SQL ? answers.buckets ?? [] : query === LINKS_SQL ? answers.links ?? [] : assert.fail('an unknown query was sent');
    if (answer instanceof Error) throw answer;
    return typeof answer === 'number' ? new Response(null, { status: answer }) : Response.json(query === REPORT_SQL ? [{ report: answer }] : answer);
  };
  return { asked, read: () => readDatabaseReport(transport, 'fixture', ref) };
}

test('the builder is told the real tables, columns, keys and access rules', async () => {
  const text = await database({ history: [{ version: '20261201', name: 'orders', total: 3 }], buckets: [{ id: 'photos', public: true }] }).read();
  assert.match(text, /table orders \(row level security on\)\n {2}columns: id uuid\n {2}PRIMARY KEY \(id\)\n {2}policy "own" for SELECT to authenticated using \(auth\.uid\(\) = id\)/);
  assert.match(text, /3 applied, newest first: 20261201 orders/);
  assert.match(text, /photos \(public\)/);
});

test('missing, unreadable and empty are three different answers', async () => {
  const missing = database({ report: { ...base, history: false, storage: false } });
  assert.match(await missing.read(), /keeps no migration history[\s\S]*not set up in this project/);
  assert.deepEqual(missing.asked, [REPORT_SQL, LINKS_SQL], 'what is not there is not asked for');
  const refused = await database({ history: new Error('refused'), buckets: 400 }).read();
  assert.match(refused, /a history, but it could not be read[\s\S]*its buckets could not be read/);
  assert.match(refused, /table orders/, 'the rest is still told');
  assert.match(await database({}).read(), /the history is empty[\s\S]*no buckets yet/);
  assert.match(await database({ report: { ...base, tables: [] } }).read(), /no tables yet/);
  assert.match(await database({ report: 503 }).read(), /could not be read just now/);
});

test('open tables, locked tables, bypassing views and open functions are pointed out', () => {
  const fn = (name: string, more: object) => ({ name, takes: '', gives: 'void', definer: true, open: true, pinned: true, ...more });
  const found = databaseProblems({
    tables: [table('safe'), table('open', { rls: false }), table('hidden', { rls: false, open: false }), table('locked', { policies: null }), table('v_open', { kind: 'v' }), table('v_ok', { kind: 'v', invoker: true }), table('m_open', { kind: 'm' })],
    functions: [fn('admin', { pinned: false }), fn('closed', { open: false }), fn('plain', { definer: false })],
  } as never).join('\n');
  assert.deepEqual(found.split('\n').map((line) => line.split(/[ (]/)[0]), ['open', 'locked', 'v_open', 'm_open', 'admin']);
  assert.match(found, /admin\(\).*without a fixed search_path/);
});

test('a very large database names every table within the limit', async () => {
  const tables = Array.from({ length: 300 }, (_, i) => table(`table_${i}`, { columns: Array.from({ length: 20 }, (_, n) => ({ name: `column_${n}`, type: 'text', required: true })) }));
  const text = await database({ report: { ...base, tables } }).read();
  for (let i = 0; i < 300; i++) assert.ok(text.includes(`table_${i}`));
  assert.ok(text.length < 32_000);
});

test('every query only reads, and a wrong project reference sends nothing', async () => {
  for (const query of REPORT_QUERIES) {
    assert.match(query, /^select /);
    assert.doesNotMatch(query, /;|\b(insert|update|delete|drop|alter|create|grant|truncate|copy|call|do)\b/i);
  }
  await assert.rejects(readDatabaseReport(async () => assert.fail('sent'), 'fixture', 'bad/ref'));
});

test('rules that only look like protection, and what will be slow, are pointed out', async () => {
  const rule = (name: string, more: object) => ({ name, for: 'ALL', to: 'public', using: '(( SELECT auth.uid() AS uid) = user_id)', check: null, ...more });
  const tables = [table('notes', { policies: [rule('fine', {}), rule('read all', { for: 'SELECT', using: 'true' }), rule('write all', { using: 'true' }), rule('add', { for: 'INSERT', to: 'authenticated', using: null, check: '(true)' }), rule('server', { to: 'service_role', using: 'true' }),
    rule('admins', { using: "(((( SELECT auth.jwt() AS jwt) -> 'user_metadata'::text) ->> 'role'::text) = 'admin'::text)" }), rule('each row', { using: '(auth.uid() = user_id)' })] }),
    table('people', { rls: false, keys: null, columns: [{ name: 'email', type: 'text', required: true }, { name: 'password_hash', type: 'text', required: true }] })] as never;
  const found = databaseProblems({ tables, functions: [] });
  assert.deepEqual(found.map((line) => /"([^"]+)"/.exec(line)?.[1] ?? line.split(' ')[0]), ['write all', 'add', 'admins', 'people']);
  assert.match(found[0]!, /lets anyone change any row/);
  assert.match(found[1]!, /every signed-in person insert any row/);
  assert.match(found[3]!, /including password_hash\./);
  const slow = databaseSlowness({ tables }, [{ table: 'notes', link: 'notes_user_id_fkey', rule: 'FOREIGN KEY (user_id) REFERENCES people(id)' }]);
  assert.deepEqual(slow.map((line) => line.split(' ').slice(0, 3).join(' ')), ['notes has no', 'Policy "each row"', 'people has no']);
  assert.match(await database({ links: [{ table: 'orders', link: 'orders_shop_fkey', rule: 'FOREIGN KEY (shop) REFERENCES shops(id)' }] }).read(), /Will slow down as it grows[\s\S]*orders_shop_fkey/);
  assert.match(await database({ links: new Error('refused') }).read(), /table orders/, 'a refused check does not lose the report');
});
