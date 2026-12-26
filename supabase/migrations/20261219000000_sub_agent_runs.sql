-- Additive. Stores the sub-agent task graph snapshot for a run so it survives a restart.
-- NOT applied to production: needs the migration gates in docs/xroga/CHANGE_SAFETY.md first.
create table if not exists public.sub_agent_runs (
  run_id uuid primary key,
  tenant_id uuid not null,
  user_id uuid not null,
  revision integer not null check (revision >= 0),
  snapshot jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists sub_agent_runs_tenant_idx on public.sub_agent_runs (tenant_id, updated_at desc);
alter table public.sub_agent_runs enable row level security;
-- No policies: only the backend service role reads or writes this table.
-- Applied 2026-12-19 as sub_agent_runs_service_grants: this project grants nothing by default.
grant select, insert, update on public.sub_agent_runs to service_role;
