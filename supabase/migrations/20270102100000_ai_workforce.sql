-- AI employees (/employees): companies, hired AI employees, their projects, tasks, notes, schedules and activity.
-- Expand-only: new tables. No existing table, column, grant or policy is changed. Human members are Xroga Team members
-- (20261102000000_team_invitations.sql). Not authorised for production until the gates in AGENTS.md pass.
-- Rollback: drop the eight workforce_* tables, workforce_events first.
--
-- Authority: the backend derives the actor from the verified session and checks the company before any query
-- (backend/src/services/workforce/service.ts). Client roles get no access at all.
begin;

create table if not exists public.workforce_companies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  name text not null check (char_length(name) between 2 and 60),
  business text not null default '' check (char_length(business) <= 2000),
  timezone text not null default 'UTC',
  created_at timestamptz not null default now()
);

create table if not exists public.workforce_employees (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.workforce_companies(id) on delete cascade,
  template_id text,
  name text not null check (char_length(name) between 1 and 40),
  title text not null,
  department text not null,
  character_id text not null,
  instructions text not null,
  responsibilities jsonb not null default '[]'::jsonb,
  skills jsonb not null default '[]'::jsonb,
  apps jsonb not null default '[]'::jsonb,
  level text not null default 'draft' check (level in ('read', 'draft', 'act')),
  status text not null default 'active' check (status in ('active', 'paused', 'retired')),
  monthly_task_limit integer not null default 200 check (monthly_task_limit between 0 and 1000),
  manager_employee_id uuid references public.workforce_employees(id) on delete set null,
  manager_user_id uuid references auth.users(id) on delete set null,
  is_lead boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.workforce_people (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.workforce_companies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  job_title text not null default '',
  department text not null default '',
  manager_user_id uuid references auth.users(id) on delete set null,
  manager_employee_id uuid references public.workforce_employees(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (company_id, user_id)
);

create table if not exists public.workforce_duties (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.workforce_companies(id) on delete cascade,
  employee_id uuid not null references public.workforce_employees(id) on delete cascade,
  title text not null,
  instructions text not null,
  condition text,
  repeat jsonb not null,
  timezone text not null default 'UTC',
  enabled boolean not null default true,
  next_run_at timestamptz,
  last_run_at timestamptz,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.workforce_projects (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.workforce_companies(id) on delete cascade,
  objective text not null,
  status text not null check (status in ('planning', 'running', 'waiting_approval', 'waiting_person', 'done', 'failed', 'cancelled')),
  created_by uuid not null references auth.users(id) on delete cascade,
  manager_employee_id uuid references public.workforce_employees(id) on delete set null,
  team jsonb not null default '[]'::jsonb,
  apps_allowed boolean not null default false,
  graph jsonb,
  deliverable text,
  note text,
  duty_id uuid references public.workforce_duties(id) on delete set null,
  revision integer not null default 0,
  claimed_until timestamptz not null default '1970-01-01T00:00:00Z',
  created_at timestamptz not null default now()
);

create table if not exists public.workforce_tasks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.workforce_companies(id) on delete cascade,
  project_id uuid not null references public.workforce_projects(id) on delete cascade,
  node_id text not null,
  title text not null,
  instructions text not null,
  assignee_employee_id uuid references public.workforce_employees(id) on delete set null,
  assignee_user_id uuid references auth.users(id) on delete set null,
  depends_on jsonb not null default '[]'::jsonb,
  status text not null check (status in ('queued', 'working', 'waiting_approval', 'waiting_person', 'blocked', 'done', 'failed', 'cancelled')),
  read_request text,
  action_request text,
  proposal jsonb,
  result text,
  note text,
  resolution jsonb,
  feedback text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, node_id)
);

create table if not exists public.workforce_notes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.workforce_companies(id) on delete cascade,
  employee_id uuid not null references public.workforce_employees(id) on delete cascade,
  kind text not null check (kind in ('knowledge', 'memory', 'chat_person', 'chat_employee')),
  text text not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.workforce_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.workforce_companies(id) on delete cascade,
  project_id uuid references public.workforce_projects(id) on delete set null,
  task_id uuid references public.workforce_tasks(id) on delete set null,
  employee_id uuid references public.workforce_employees(id) on delete set null,
  actor_user_id uuid references auth.users(id) on delete set null,
  kind text not null,
  detail text not null,
  created_at timestamptz not null default now()
);

create index if not exists workforce_companies_owner on public.workforce_companies (owner_id);
create index if not exists workforce_companies_team on public.workforce_companies (team_id);
create index if not exists workforce_employees_company on public.workforce_employees (company_id);
create index if not exists workforce_duties_due on public.workforce_duties (next_run_at) where enabled;
create index if not exists workforce_projects_company on public.workforce_projects (company_id, created_at desc);
create index if not exists workforce_projects_open on public.workforce_projects (claimed_until) where status in ('planning', 'running');
create index if not exists workforce_tasks_company on public.workforce_tasks (company_id, project_id);
create index if not exists workforce_notes_employee on public.workforce_notes (company_id, employee_id, created_at);
create index if not exists workforce_events_company on public.workforce_events (company_id, created_at desc);
create index if not exists workforce_events_runs on public.workforce_events (employee_id, created_at) where kind = 'task_run';

do $lock$
declare t text;
begin
  foreach t in array array['workforce_companies', 'workforce_employees', 'workforce_people', 'workforce_duties', 'workforce_projects', 'workforce_tasks', 'workforce_notes', 'workforce_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $lock$;

commit;
