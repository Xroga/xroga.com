/** The real device store against the real tables. A disposable PostgreSQL stands in for the database; the few calls the
 *  store makes are turned into SQL here, in place of the hosted API in front of it. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import pg from 'pg';
import * as devices from '../src/ai/computerDevices.js';
import { supabaseDeviceStore } from '../src/ai/computerDeviceStore.js';

const url = process.env.XB01_DIAGNOSTICS_TEST_DATABASE_URL ?? '';

/** The calls the store makes, as SQL. Column names come from the store's own code; every value is bound. */
function client(pool: pg.Pool) {
  return { from(table: string) {
    const filters: Array<[string, unknown[]]> = [];
    let columns = '*', order = '', limit = '', one = false, change: Record<string, unknown> | undefined, insert: Record<string, unknown> | undefined;
    const run = async () => {
      const params: unknown[] = [];
      const bind = (value: unknown) => { params.push(value !== null && typeof value === 'object' ? JSON.stringify(value) : value); return '$' + params.length; };
      let sql: string;
      if (insert) {
        const keys = Object.keys(insert);
        sql = `INSERT INTO public.${table} (${keys.join(',')}) VALUES (${keys.map((key) => bind(insert![key])).join(',')}) RETURNING ${columns}`;
      } else {
        const set = change ? Object.keys(change).map((key) => `${key} = ${bind(change![key])}`).join(',') : '';
        const conditions = filters.map(([text, values]) => { let next = 0; return text.replace(/\?/g, () => bind(values[next++])); });
        const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
        sql = set ? `UPDATE public.${table} SET ${set}${where} RETURNING ${columns}` : `SELECT ${columns} FROM public.${table}${where}${order}${limit}`;
      }
      // The hosted API answers with times as text.
      const rows = JSON.parse(JSON.stringify((await pool.query(sql, params)).rows)) as unknown[];
      return { data: one ? rows[0] ?? null : rows, error: null };
    };
    const query: Record<string, unknown> = {
      select: (list: string) => { columns = list; return query; },
      insert: (item: Record<string, unknown>) => { insert = item; return query; },
      update: (item: Record<string, unknown>) => { change = item; return query; },
      eq: (column: string, value: unknown) => { filters.push([`${column} = ?`, [value]]); return query; },
      lt: (column: string, value: unknown) => { filters.push([`${column} < ?`, [value]]); return query; },
      is: (column: string) => { filters.push([`${column} IS NULL`, []]); return query; },
      in: (column: string, list: unknown[]) => { filters.push([`${column} IN (${list.map(() => '?').join(',')})`, list]); return query; },
      order: (column: string) => { order = ` ORDER BY ${column}`; return query; },
      limit: (count: number) => { limit = ` LIMIT ${Number(count)}`; return query; },
      single: () => { one = true; return query; },
      maybeSingle: () => { one = true; return query; },
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => run().then(resolve, reject),
    };
    return query;
  } };
}

test('a computer key reaches only its own steps, a removed computer is refused, and approval is single use', async () => {
  assert.equal(process.env.XB01_DISPOSABLE_DATABASE, '1', 'Only a disposable database may be used.');
  assert.match(url, /@(127\.0\.0\.1|localhost)[:/]/, 'Only a local database may be used.');
  const pool = new pg.Pool({ connectionString: url, max: 2 });
  // Fresh people each run, so earlier rows are never in the way.
  const alice = randomUUID(), bob = randomUUID();
  try {
    await pool.query('CREATE SCHEMA IF NOT EXISTS auth');
    await pool.query('CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY)');
    for (const role of ['anon', 'authenticated', 'service_role']) {
      if (!(await pool.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role])).rowCount) await pool.query(`CREATE ROLE ${role}`);
    }
    await pool.query(readFileSync(new URL('../../supabase/migrations/20261214120000_computer_devices.sql', import.meta.url), 'utf8'));
    await pool.query('INSERT INTO auth.users (id) VALUES ($1), ($2)', [alice, bob]);
    const store = supabaseDeviceStore(client(pool) as never);
    const mine = await devices.addDevice(store, alice, 'Home PC', 'Windows');
    const theirs = await devices.addDevice(store, bob, 'Office PC', 'Linux');
    await devices.poll(store, mine.token);
    await devices.poll(store, theirs.token);
    const step = await devices.sendJob(store, alice, mine.id, { tool: 'run', args: { command: 'whoami' } });
    assert.deepEqual(await devices.poll(store, theirs.token), {}, 'another computer is given nothing');
    await assert.rejects(devices.sendJob(store, bob, mine.id, { tool: 'run', args: {} }), { status: 404 });
    await assert.rejects(devices.readJob(store, bob, step), { status: 404 });
    assert.equal((await devices.poll(store, mine.token) as { job: { approved: boolean } }).job.approved, false);
    await devices.finishJob(store, theirs.token, step, { ok: true, result: 'forged' });
    await devices.finishJob(store, mine.token, step, { ok: false, needsApproval: true });
    assert.deepEqual((await devices.readJob(store, alice, step)).result, { ok: false, needsApproval: true });
    await assert.rejects(devices.approveJob(store, bob, step), { status: 404 });
    const allowed = await devices.approveJob(store, alice, step);
    await assert.rejects(devices.approveJob(store, alice, step), { status: 409 });
    assert.deepEqual((await devices.poll(store, mine.token) as { job: unknown }).job, { id: allowed, tool: 'run', args: { command: 'whoami' }, approved: true });
    await devices.removeDevice(store, alice, mine.id);
    await assert.rejects(devices.poll(store, mine.token), { status: 401 });
  } finally {
    await pool.end();
  }
});
