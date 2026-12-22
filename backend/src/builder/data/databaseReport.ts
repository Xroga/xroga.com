import type { SupabaseTransport } from './restPort.js';
import { SUPABASE_REF } from './port.js';

/**
 * What a connected Supabase database really holds, for the builder to write against (Batch 2 #30). Three fixed
 * SELECTs over the catalog, read through the same pinned connection as every other Supabase read; no row of any
 * table the person keeps data in is read, and nothing can be written. A part that is not there, a part that may not
 * be read and a part that is empty are three different answers, and each is said as what it is.
 */
export const REPORT_SQL = `select jsonb_build_object(
 'tables', coalesce((select jsonb_agg(jsonb_build_object(
   'name', c.relname, 'kind', c.relkind, 'rls', c.relrowsecurity,
   'invoker', coalesce('security_invoker=true' = any(c.reloptions) or 'security_invoker=on' = any(c.reloptions), false),
   'open', has_table_privilege('anon', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'select'),
   'columns', (select jsonb_agg(jsonb_build_object('name', a.attname, 'type', format_type(a.atttypid, a.atttypmod), 'required', a.attnotnull and not a.atthasdef and a.attidentity = '') order by a.attnum) from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped),
   'keys', (select jsonb_agg(pg_get_constraintdef(k.oid) order by k.contype desc, k.conname) from pg_constraint k where k.conrelid = c.oid and k.contype in ('p', 'f', 'u')),
   'policies', (select jsonb_agg(jsonb_build_object('name', p.policyname, 'for', p.cmd, 'to', array_to_string(p.roles, ', '), 'using', left(p.qual, 300), 'check', left(p.with_check, 300)) order by p.policyname) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname)
  ) order by c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p', 'f', 'v', 'm')), '[]'::jsonb),
 'functions', coalesce((select jsonb_agg(jsonb_build_object(
   'name', f.proname, 'takes', pg_get_function_identity_arguments(f.oid), 'gives', pg_get_function_result(f.oid),
   'definer', f.prosecdef, 'open', has_function_privilege('anon', f.oid, 'execute'),
   'pinned', exists (select 1 from unnest(f.proconfig) s where s like 'search_path=%')
  ) order by f.proname) from pg_proc f join pg_namespace n on n.oid = f.pronamespace
  where n.nspname = 'public' and f.prokind in ('f', 'p') and not exists (select 1 from pg_depend d where d.objid = f.oid and d.classid = 'pg_proc'::regclass and d.deptype = 'e')), '[]'::jsonb),
 'history', to_regclass('supabase_migrations.schema_migrations') is not null,
 'storage', to_regclass('storage.buckets') is not null) as report`;
export const HISTORY_SQL = "select m.version, to_jsonb(m)->>'name' as name, count(*) over () as total from supabase_migrations.schema_migrations m order by m.version desc limit 5";
export const BUCKETS_SQL = 'select b.id, b.public from storage.buckets b order by b.id limit 100';
export const REPORT_QUERIES: readonly string[] = [REPORT_SQL, HISTORY_SQL, BUCKETS_SQL];

interface Table { name: string; kind: string; rls: boolean; invoker: boolean; open: boolean; columns: Array<{ name: string; type: string; required: boolean }> | null; keys: string[] | null; policies: Array<{ name: string; for: string; to: string; using: string | null; check: string | null }> | null }
interface Fn { name: string; takes: string; gives: string | null; definer: boolean; open: boolean; pinned: boolean }
interface Report { tables: Table[]; functions: Fn[]; history: boolean; storage: boolean }

const KIND: Record<string, string> = { r: 'table', p: 'table', f: 'foreign table', v: 'view', m: 'materialized view' };
const LONGEST = 24_000;

/** Ways the database hands data out or refuses it that its table list alone does not show. */
export function databaseProblems({ tables, functions }: Pick<Report, 'tables' | 'functions'>): string[] {
  return [
    ...tables.flatMap((one) => {
      if (one.kind === 'r' || one.kind === 'p') {
        if (!one.rls) return one.open ? [`${one.name} has no row level security, so visitors or any signed-in person can read every row.`] : [];
        return one.policies?.length ? [] : [`${one.name} has row level security and no policy, so the app can read and write nothing in it.`];
      }
      if (!one.open || (one.kind === 'v' && one.invoker)) return [];
      return [`${one.name} is a ${KIND[one.kind]} the app can read, and it ignores the row level security of the tables behind it.`];
    }),
    ...functions.flatMap((one) => (one.definer && one.open ? [`${one.name}() runs with its owner's rights and anyone may call it${one.pinned ? '' : ', without a fixed search_path'}.`] : [])),
  ];
}

const describe = (one: Table) => [
  `${KIND[one.kind] ?? 'table'} ${one.name}${one.kind === 'r' || one.kind === 'p' ? ` (row level security ${one.rls ? 'on' : 'off'})` : ''}`,
  `  columns: ${(one.columns ?? []).map((column) => `${column.name} ${column.type}${column.required ? ' required' : ''}`).join(', ') || 'none'}`,
  ...(one.keys ?? []).map((key) => `  ${key}`),
  ...(one.policies ?? []).map((rule) => `  policy "${rule.name}" for ${rule.for} to ${rule.to}${rule.using ? ` using ${rule.using}` : ''}${rule.check ? ` with check ${rule.check}` : ''}`),
].join('\n');

export async function readDatabaseReport(transport: SupabaseTransport, token: string, ref: string): Promise<string> {
  if (!SUPABASE_REF.test(ref)) throw new Error('That is not a valid Supabase project reference.');
  const ask = async <T>(query: string): Promise<T[] | undefined> => {
    const response = await transport(token, `/projects/${ref}/database/query`, { method: 'POST', body: JSON.stringify({ query }) });
    if (!response.ok) return undefined;
    const rows = await response.json() as unknown;
    return Array.isArray(rows) ? rows as T[] : undefined;
  };
  const report = (await ask<{ report?: Report }>(REPORT_SQL))?.[0]?.report;
  if (!report || !Array.isArray(report.tables) || !Array.isArray(report.functions)) return 'The connected database could not be read just now. Do not guess what it holds: say so, and write changes that are safe whether or not a table exists.';
  // One refused part does not lose the rest. The catalog was read, so that part alone is reported as not readable.
  const [history, buckets] = await Promise.all([
    report.history ? ask<{ version: string; name: string | null; total: number | string }>(HISTORY_SQL).catch(() => undefined) : null,
    report.storage ? ask<{ id: string; public: boolean }>(BUCKETS_SQL).catch(() => undefined) : null,
  ]);
  const problems = databaseProblems(report);
  const summary = [
    `Migrations: ${history === null ? 'this project keeps no migration history' : !history ? 'there is a history, but it could not be read' : history.length ? `${history[0]!.total} applied, newest first: ${history.map((one) => [one.version, one.name].filter(Boolean).join(' ')).join('; ')}` : 'the history is empty'}.`,
    `File storage: ${buckets === null ? 'not set up in this project' : !buckets ? 'there is storage, but its buckets could not be read' : buckets.length ? buckets.map((one) => `${one.id} (${one.public ? 'public' : 'private'})`).join(', ') : 'no buckets yet'}.`,
    `Functions: ${report.functions.length ? report.functions.map((one) => `${one.name}(${one.takes})${one.gives ? ` returns ${one.gives}` : ''}`).join('; ') : 'none'}.`,
    ...(problems.length ? [`Worth telling the person:\n${problems.map((one) => `- ${one}`).join('\n')}`] : []),
  ];
  const parts = ['The person’s connected Supabase database as it is now (read only; no stored rows were read). Match these names and types, and change it only through supabase.sql.', ...summary];
  // Every table is at least named, however many there are.
  let room = LONGEST - parts.join('\n').length;
  const brief: string[] = [];
  for (const one of report.tables) {
    const text = describe(one);
    if (text.length <= room) { parts.push(text); room -= text.length + 1; } else brief.push(one.name);
  }
  if (!report.tables.length) parts.push('It has no tables yet.');
  if (brief.length) parts.push(`Also there, not described for length: ${brief.join(', ')}.`);
  return parts.join('\n');
}
