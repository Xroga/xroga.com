-- Custom APIs a person connected with their own key (RFC-004). Additive; unused while XROGA_CUSTOM_API is off.
-- A row is one API of one owner: its base URL, how the key is sent, the operations read from its spec, and the key sealed by
-- the CredentialVault. The plain key is never stored. Only the server (service_role) reads this table, always by owner.
create table if not exists public.custom_api_connections (
  id text not null check (id ~ '^[0-9]{10}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  base_url text not null check (base_url ~ '^https://'),
  auth_style text not null check (auth_style in ('bearer','header','query','basic','oauth2','none')),
  auth_name text check (auth_name is null or auth_name ~ '^[A-Za-z0-9_.!#$%&*+^`|~''-]{1,100}$'),
  token_url text check (token_url is null or token_url ~ '^https://'),
  operations jsonb not null default '[]'::jsonb,
  spec_digest text not null check (spec_digest ~ '^[0-9a-f]{64}$'),
  key_ciphertext text,
  credential_revision integer not null default 1 check (credential_revision >= 1),
  -- No limit unless the person sets one.
  daily_call_limit integer check (daily_call_limit is null or daily_call_limit >= 1),
  calls_day date,
  calls_count integer not null default 0 check (calls_count >= 0),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (user_id, id)
);

create index if not exists custom_api_connections_user_active_idx
  on public.custom_api_connections (user_id)
  where revoked_at is null;

alter table public.custom_api_connections enable row level security;

revoke all on public.custom_api_connections from anon, authenticated;
grant all on public.custom_api_connections to service_role;
