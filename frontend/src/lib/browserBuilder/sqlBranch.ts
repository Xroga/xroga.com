/**
 * A build's database changes are tried on a throwaway copy before the reader sees them (the idea of Neon's branches).
 * The earlier SQL builds the database, each table gets a row, and the new SQL is run on top: Postgres (PGlite) for
 * Supabase files, SQLite (sql.js) otherwise. It runs in the sealed run frame and nothing of it is kept.
 */
import type { BuildFiles } from './loop';

export interface SqlBranch { engine: 'postgres' | 'sqlite'; before: Array<[string, string]>; after: Array<[string, string]> }

/** Which SQL to try, or nothing when the build changed no database file of a kind that can be run here. */
export function sqlBranch(files: BuildFiles, base: BuildFiles = {}): SqlBranch | undefined {
  const supabase = (name: string) => name === 'supabase.sql' || /^supabase\/(?:migrations\/.+|schema|seed)\.sql$/.test(name);
  const lite = (name: string) => name === 'schema.sql' || /^(?:db\/)?migrations\/.+\.sql$/.test(name);
  const engine = Object.keys(files).some(supabase) ? 'postgres' as const : 'sqlite' as const;
  // A migration is SQL written for another server as often as not; only projects known to be SQLite are run as SQLite.
  if (engine === 'sqlite' && !/d1_databases|better-sqlite3|sqlite3|node:sqlite/.test((files['wrangler.toml'] ?? '') + (files['wrangler.jsonc'] ?? '') + (files['package.json'] ?? ''))) return;
  const wanted = engine === 'postgres' ? supabase : lite;
  // The whole schema goes first, then migrations in name order, then data.
  const rank = (name: string) => (/seed/.test(name) ? 2 : /migrations\//.test(name) ? 1 : 0);
  const names = Object.keys(files).filter(wanted).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  if (!names.some((name) => files[name] !== base[name])) return;
  const kept = names.filter((name) => base[name] === files[name]);
  return { engine, before: kept.map((name) => [name, files[name]!]), after: names.filter((name) => !kept.includes(name)).map((name) => [name, files[name]!]) };
}

/** What Supabase has before the project's first statement, enough for tables, policies and triggers to be made. */
const SUPABASE = `create role anon; create role authenticated; create role service_role;
create schema auth; create schema storage; create schema extensions; create publication supabase_realtime;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, phone text, raw_user_meta_data jsonb, raw_app_meta_data jsonb, created_at timestamptz default now(), updated_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as 'select null::uuid';
create function auth.role() returns text language sql stable as 'select ''anon''::text';
create function auth.email() returns text language sql stable as 'select null::text';
create function auth.jwt() returns jsonb language sql stable as 'select ''{}''::jsonb';
create table storage.buckets (id text primary key, name text, public boolean, owner uuid, file_size_limit bigint, allowed_mime_types text[], created_at timestamptz default now());
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, owner_id text, metadata jsonb, created_at timestamptz default now());
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as 'select string_to_array(name, ''/'')';
create function storage.filename(name text) returns text language sql immutable as 'select name';
create function storage.extension(name text) returns text language sql immutable as 'select name';`;

const data = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');

export function sqlBranchDocument(plan: SqlBranch, nonce: string): string {
  const run = `var problems=[];function send(engine){parent.postMessage({xrogaProgram:${data(nonce)},problems:problems,engine:engine},"*")}
var plan=${data(plan)};
// What only the hosted service has (its extensions, scheduled jobs, secret store) is not the build's mistake.
var elsewhere=/extension|cron\\.|vault\\.|pgsodium|net\\.http|realtime\\.|supabase_functions/i;
(async function(){var exec,all;try{
if(plan.engine==="postgres"){var lib=await import("https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.3.14/dist/index.js"),db=await lib.PGlite.create();await db.exec(${data(SUPABASE)});exec=function(s){return db.exec(s)};all=async function(s){return(await db.query(s)).rows}}
else{await new Promise(function(yes,no){var s=document.createElement("script");s.src="https://cdn.jsdelivr.net/npm/sql.js@1.13.0/dist/sql-wasm.js";s.onload=yes;s.onerror=no;document.head.appendChild(s)});
var SQL=await window.initSqlJs({locateFile:function(f){return"https://cdn.jsdelivr.net/npm/sql.js@1.13.0/dist/"+f}}),lite=new SQL.Database();exec=async function(s){lite.exec(s)};all=async function(s){var r=lite.exec(s)[0];return r?r.values.map(function(v){return Object.fromEntries(r.columns.map(function(c,i){return[c,v[i]]}))}):[]}}
}catch(e){return send(false)}
var apply=async function(list){for(var one of list){try{await exec(one[1].replace(/^\\s*create\\s+extension[^;]*;/gim,""))}catch(e){var text=String(e.message||e);if(!elsewhere.test(text)){problems.push(one[0]+" does not run on the database: "+text.slice(0,300));return false}}}return true};
if(await apply(plan.before)){
var tables=plan.before.length?await all(plan.engine==="postgres"?"select table_name as name from information_schema.tables where table_schema='public' and table_type='BASE TABLE'":"select name from sqlite_master where type='table' and name not like 'sqlite_%'"):[];
for(var t of tables){try{await exec('insert into "'+t.name+'" default values')}catch(e){}}
await apply(plan.after)}
send(true)})();`;
  return '<!doctype html><html><head><meta charset="utf-8"></head><body><script>' + run + '</scr' + 'ipt></body></html>';
}
