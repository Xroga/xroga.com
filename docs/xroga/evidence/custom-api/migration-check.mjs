// Runs the custom API migration in a real Postgres engine (PGlite) with stand-ins for Supabase's auth schema and roles.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
const sql = readFileSync(process.argv[2], 'utf8');
const db = new PGlite();
let failures = 0;
const check = (name, ok, detail = '') => { if (!ok) failures += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const refuses = async (name, q, params = []) => { try { await db.query(q, params); check(name, false, 'accepted'); } catch (e) { check(name, true, e.message.split('\n')[0].slice(0, 90)); } };

await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls; -- as in Supabase
  create schema auth; create table auth.users (id uuid primary key);
  grant usage on schema public to anon, authenticated, service_role;
  insert into auth.users values ('11111111-1111-4111-8111-111111111111'), ('22222222-2222-4222-8222-222222222222');
`);
await db.exec(sql);
await db.exec(sql);
check('Migration applies, and applies again without error (safe to re-run)', true);

const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222';
const digest = 'a'.repeat(64);
const insert = (over = {}) => {
  const row = { id: '1234567890', user_id: A, name: 'Pet Store', base_url: 'https://petstore3.swagger.io/api/v3', auth_style: 'header', auth_name: 'api_key', token_url: null, spec_digest: digest, daily_call_limit: null, ...over };
  const cols = Object.keys(row);
  return db.query(`insert into public.custom_api_connections (${cols.join(',')}, operations, key_ciphertext) values (${cols.map((_, i) => `$${i + 1}`).join(',')}, '[]'::jsonb, 'sealed')`, Object.values(row));
};
await insert();
check('A normal row is stored (no daily limit by default)', (await db.query(`select daily_call_limit from public.custom_api_connections`)).rows[0].daily_call_limit === null);
await insert({ id: '2222222222', auth_style: 'oauth2', auth_name: null, token_url: 'https://auth.example.com/token' });
check('An OAuth 2 row with a token address is stored', true);
await insert({ id: '3333333333', user_id: B, auth_name: 'X-Api_Key.v2' });
check('Header names with standard characters are stored', true);
await insert({ id: '4444444444', daily_call_limit: 50 });
check('A daily limit set by the person is stored', true);

await refuses('Refuses an http:// address', `insert into public.custom_api_connections (id,user_id,name,base_url,auth_style,spec_digest) values ('5555555555',$1,'x','http://a.example','none',$2)`, [A, digest]);
await refuses('Refuses an http:// token address', `insert into public.custom_api_connections (id,user_id,name,base_url,auth_style,token_url,spec_digest) values ('5555555555',$1,'x','https://a.example','oauth2','http://t.example',$2)`, [A, digest]);
await refuses('Refuses an unknown key style', `insert into public.custom_api_connections (id,user_id,name,base_url,auth_style,spec_digest) values ('5555555555',$1,'x','https://a.example','cookie',$2)`, [A, digest]);
await refuses('Refuses a malformed id', `insert into public.custom_api_connections (id,user_id,name,base_url,auth_style,spec_digest) values ('12ab',$1,'x','https://a.example','none',$2)`, [A, digest]);
await refuses('Refuses a header name with a line break', `insert into public.custom_api_connections (id,user_id,name,base_url,auth_style,auth_name,spec_digest) values ('5555555555',$1,'x','https://a.example','header',E'a\\nb',$2)`, [A, digest]);
await refuses('Refuses a daily limit of 0', `insert into public.custom_api_connections (id,user_id,name,base_url,auth_style,daily_call_limit,spec_digest) values ('5555555555',$1,'x','https://a.example','none',0,$2)`, [A, digest]);
await refuses('Refuses an owner who is not a real user', `insert into public.custom_api_connections (id,user_id,name,base_url,auth_style,spec_digest) values ('5555555555','33333333-3333-4333-8333-333333333333','x','https://a.example','none',$1)`, [digest]);
await refuses('Refuses the same id twice for one owner', `insert into public.custom_api_connections (id,user_id,name,base_url,auth_style,spec_digest) values ('1234567890',$1,'x','https://a.example','none',$2)`, [A, digest]);

// The store's call counter: compare-and-set, exactly as supabaseCustomApiStore.reserveCall filters it.
const cas = (count, day) => db.query(`update public.custom_api_connections set calls_day = current_date, calls_count = $3
  where user_id = $1 and id = $2 and revoked_at is null and calls_count = $4 and ${day === null ? 'calls_day is null' : 'calls_day = current_date'} returning id`, [A, '1234567890', count + 1, count]);
check('First call is counted', (await cas(0, null)).rows.length === 1);
check('A second writer with the same stale count is refused (no double count)', (await cas(0, null)).rows.length === 0);
check('The next call with the fresh count is counted', (await cas(1, 'today')).rows.length === 1);

// Revoke clears the sealed key; a revoked row is never counted again.
await db.query(`update public.custom_api_connections set revoked_at = now(), key_ciphertext = null where user_id = $1 and id = $2 and revoked_at is null`, [A, '1234567890']);
check('Removing an API clears the sealed key', (await db.query(`select key_ciphertext from public.custom_api_connections where id='1234567890'`)).rows[0].key_ciphertext === null);
check('A removed API is not counted again', (await cas(2, 'today')).rows.length === 0);

// Only the server can read the table.
for (const role of ['anon', 'authenticated']) {
  await db.exec(`set role ${role}`);
  try { await db.query(`select * from public.custom_api_connections`); check(`${role} cannot read the table`, false, 'read allowed'); }
  catch (e) { check(`${role} cannot read the table`, /permission denied/.test(e.message), e.message.slice(0, 60)); }
  await db.exec('reset role');
}
await db.exec('set role service_role');
check('The server role can read the table', (await db.query(`select count(*)::int as n from public.custom_api_connections`)).rows[0].n === 4);
await db.exec('reset role');
check('Row level security is on', (await db.query(`select relrowsecurity from pg_class where relname='custom_api_connections'`)).rows[0].relrowsecurity === true);

await db.query(`delete from auth.users where id = $1`, [B]);
check('Deleting a user deletes their APIs', (await db.query(`select count(*)::int as n from public.custom_api_connections where user_id = $1`, [B])).rows[0].n === 0);

console.log(failures ? `\n${failures} check(s) failed` : '\nAll migration checks passed');
process.exitCode = failures ? 1 : 0;
