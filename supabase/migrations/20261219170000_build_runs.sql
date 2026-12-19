-- A server-side record of each browser build: metadata and a timeline only. Files stay on the person's device.
-- Additive: one new table. Nothing existing is altered.
-- Rollback: drop table public.xroga_build_runs;

create table if not exists public.xroga_build_runs (
  user_id uuid not null,
  build_id text not null,
  trace_id text,
  chat_id text,
  status text not null,
  effort text,
  request text not null default '',
  events jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, build_id),
  constraint xroga_build_runs_events_array check (jsonb_typeof(events) = 'array')
);

create index if not exists xroga_build_runs_user_recent on public.xroga_build_runs (user_id, updated_at desc);

alter table public.xroga_build_runs enable row level security;

-- The owner may read their own rows. Writes go only through the API (service role), which takes the owner from the
-- verified session and validates the payload; no browser role can insert, update or delete.
drop policy if exists xroga_build_runs_owner_read on public.xroga_build_runs;
create policy xroga_build_runs_owner_read on public.xroga_build_runs for select to authenticated using (user_id = auth.uid());

revoke all on public.xroga_build_runs from public, anon;
revoke insert, update, delete, truncate on public.xroga_build_runs from authenticated;
grant select on public.xroga_build_runs to authenticated;
grant select, insert, update, delete on public.xroga_build_runs to service_role;
