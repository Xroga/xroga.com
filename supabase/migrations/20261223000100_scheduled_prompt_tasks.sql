-- Scheduled AI tasks: a person asks in chat for something to run later, repeatedly, or to tell them when a condition is met.
-- They extend the existing business automations (same table, same Cloud Scheduler tick) instead of adding a second scheduler.
-- Additive only: new columns with defaults, wider checks for the new kind. Existing workflow rules are unchanged.
-- Rollback: delete prompt rows (run_kind = 'prompt'), then drop the added columns and restore the two checks below.

alter table public.business_automation_rules
  add column if not exists run_kind text not null default 'workflow',
  add column if not exists repeat jsonb,
  add column if not exists condition text,
  add column if not exists timezone text;

alter table public.business_automation_rules
  drop constraint if exists business_automation_rules_run_kind_check,
  add constraint business_automation_rules_run_kind_check check (run_kind in ('workflow', 'prompt'));

-- Workflow rules keep their one-hour floor in code; a prompt may repeat as often as the five-minute tick.
alter table public.business_automation_rules
  drop constraint if exists business_automation_rules_interval_seconds_check,
  add constraint business_automation_rules_interval_seconds_check
    check (interval_seconds is null or (interval_seconds >= 300 and interval_seconds <= 2592000));

alter table public.business_automation_rules
  drop constraint if exists business_automation_schedule_shape,
  add constraint business_automation_schedule_shape check (
    (run_kind = 'workflow' and schedule_kind = 'interval' and interval_seconds is not null and trigger_id is null)
    or (run_kind = 'workflow' and schedule_kind = 'trigger' and trigger_id is not null and interval_seconds is null)
    or (run_kind = 'prompt' and schedule_kind = 'interval' and trigger_id is null and repeat is not null)
  );

alter table public.business_automation_events
  add column if not exists subagent_run_id text,
  add column if not exists answer text,
  add column if not exists outcome text,
  add column if not exists finished_at timestamptz;

alter table public.business_automation_events
  drop constraint if exists business_automation_events_status_check,
  add constraint business_automation_events_status_check check (status in ('claimed', 'started', 'failed', 'finished'));

alter table public.business_automation_events
  drop constraint if exists business_automation_events_outcome_check,
  add constraint business_automation_events_outcome_check check (outcome is null or outcome in ('told', 'quiet', 'failed'));

create index if not exists business_automation_rules_due_prompt
  on public.business_automation_rules (next_run_at)
  where enabled and run_kind = 'prompt';
