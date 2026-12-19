-- Durable cancellation epoch, worker claim (fencing) and wait state for sub-agent runs. Additive.
alter table public.sub_agent_runs
  add column if not exists cancel_generation integer not null default 0,
  add column if not exists cancel_ack_generation integer not null default 0,
  add column if not exists cancel_requested_at timestamptz,
  add column if not exists cancel_reason text,
  add column if not exists worker_id text,
  add column if not exists heartbeat_at timestamptz,
  add column if not exists wait_state text,
  add column if not exists wait_until timestamptz;

-- Atomically raises the cancellation epoch. Returns the new generation, or null when the run is not this owner's.
create or replace function public.sub_agent_request_cancel(p_run uuid, p_tenant uuid, p_user uuid, p_reason text)
returns integer language sql security definer set search_path = public as $$
  update public.sub_agent_runs
     set cancel_generation = cancel_generation + 1, cancel_requested_at = now(), cancel_reason = left(coalesce(p_reason, ''), 200)
   where run_id = p_run and tenant_id = p_tenant and user_id = p_user
  returning cancel_generation;
$$;

-- One call does the heartbeat, the claim and the cancellation read. held=false means another live worker owns the run.
create or replace function public.sub_agent_beat(p_run uuid, p_tenant uuid, p_user uuid, p_worker text, p_stale_seconds integer, p_wait_state text, p_wait_until timestamptz)
returns table(held boolean, cancel_generation integer, cancel_ack_generation integer) language plpgsql security definer set search_path = public as $$
declare r public.sub_agent_runs;
begin
  update public.sub_agent_runs s
     set worker_id = p_worker, heartbeat_at = now(), wait_state = p_wait_state, wait_until = p_wait_until
   where s.run_id = p_run and s.tenant_id = p_tenant and s.user_id = p_user
     and (s.worker_id is null or s.worker_id = p_worker or s.heartbeat_at is null or s.heartbeat_at < now() - make_interval(secs => p_stale_seconds))
  returning * into r;
  if found then
    return query select true, r.cancel_generation, r.cancel_ack_generation;
  else
    return query select false, s.cancel_generation, s.cancel_ack_generation from public.sub_agent_runs s
      where s.run_id = p_run and s.tenant_id = p_tenant and s.user_id = p_user;
  end if;
end $$;

create or replace function public.sub_agent_ack_cancel(p_run uuid, p_tenant uuid, p_user uuid, p_worker text, p_generation integer)
returns boolean language sql security definer set search_path = public as $$
  with u as (
    update public.sub_agent_runs set cancel_ack_generation = greatest(cancel_ack_generation, p_generation), wait_state = null, wait_until = null
     where run_id = p_run and tenant_id = p_tenant and user_id = p_user and worker_id = p_worker returning 1)
  select exists(select 1 from u);
$$;

-- A finished or stopped worker lets go so a resume does not wait for the heartbeat to go stale.
create or replace function public.sub_agent_release(p_run uuid, p_tenant uuid, p_user uuid, p_worker text)
returns boolean language sql security definer set search_path = public as $$
  with u as (update public.sub_agent_runs set worker_id = null, wait_state = null, wait_until = null
     where run_id = p_run and tenant_id = p_tenant and user_id = p_user and worker_id = p_worker returning 1)
  select exists(select 1 from u);
$$;

revoke all on function public.sub_agent_request_cancel(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.sub_agent_beat(uuid, uuid, uuid, text, integer, text, timestamptz) from public, anon, authenticated;
revoke all on function public.sub_agent_ack_cancel(uuid, uuid, uuid, text, integer) from public, anon, authenticated;
revoke all on function public.sub_agent_release(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.sub_agent_request_cancel(uuid, uuid, uuid, text) to service_role;
grant execute on function public.sub_agent_beat(uuid, uuid, uuid, text, integer, text, timestamptz) to service_role;
grant execute on function public.sub_agent_ack_cancel(uuid, uuid, uuid, text, integer) to service_role;
grant execute on function public.sub_agent_release(uuid, uuid, uuid, text) to service_role;
