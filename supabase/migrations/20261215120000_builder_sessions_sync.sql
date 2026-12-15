-- Browser builder sessions follow the account across devices. Additive; each person reads and writes only their own rows.
create table if not exists public.xroga_builder_sessions (
 user_id uuid not null references auth.users(id) on delete cascade,
 id text not null check (char_length(id) between 1 and 160),
 status text not null default 'planning',
 session jsonb not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key (user_id,id),
 constraint xroga_builder_sessions_size check (pg_column_size(session) <= 8000000)
);
create index if not exists idx_xroga_builder_sessions_recent on public.xroga_builder_sessions(user_id,updated_at desc);
alter table public.xroga_builder_sessions enable row level security;
drop policy if exists "builder_sessions_own" on public.xroga_builder_sessions;
create policy "builder_sessions_own" on public.xroga_builder_sessions for all to authenticated
 using ((select auth.uid())=user_id)
 with check ((select auth.uid())=user_id);
grant select, insert, update, delete on public.xroga_builder_sessions to authenticated, service_role;
notify pgrst, 'reload schema';
