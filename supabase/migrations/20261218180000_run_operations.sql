-- Durable per-operation state for Browser Operator runs (additive; nothing existing is changed or removed).
-- run_operations = current state of each operation; run_operation_events = immutable history. Independent operations of one run
-- no longer share one whole-run JSON blob, so they do not need one run-wide exclusive lease.
CREATE TABLE IF NOT EXISTS public.run_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  run_id uuid NOT NULL,
  parent_id uuid REFERENCES public.run_operations(id),
  tool_call_id text,
  kind text NOT NULL,
  effect text NOT NULL DEFAULT 'unknown',
  resource_key text,
  idempotency_key text NOT NULL,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued','running','waiting_for_provider','waiting_for_external_service','waiting_for_browser','waiting_for_dependency','retry_scheduled','succeeded','failed','cancel_requested','cancelled')),
  version bigint NOT NULL DEFAULT 0,
  fence bigint NOT NULL DEFAULT 0,
  worker_id text,
  attempt integer NOT NULL DEFAULT 0,
  next_eligible_at timestamptz NOT NULL DEFAULT now(),
  input jsonb,
  output jsonb,
  failure_class text,
  trace_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, run_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS run_operations_run_idx ON public.run_operations (owner_id, run_id, status);
CREATE INDEX IF NOT EXISTS run_operations_due_idx ON public.run_operations (next_eligible_at) WHERE status IN ('queued','retry_scheduled');

CREATE TABLE IF NOT EXISTS public.run_operation_events (
  seq bigserial PRIMARY KEY,
  operation_id uuid NOT NULL REFERENCES public.run_operations(id),
  owner_id uuid NOT NULL,
  run_id uuid NOT NULL,
  version bigint NOT NULL,
  from_status text,
  to_status text NOT NULL,
  fence bigint NOT NULL,
  detail jsonb,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS run_operation_events_op_idx ON public.run_operation_events (operation_id, seq);

ALTER TABLE public.run_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.run_operation_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.run_operations, public.run_operation_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.run_operation_events_seq_seq FROM PUBLIC, anon, authenticated;

-- Create-or-get: the same (owner, run, idempotency key) always returns the same operation.
CREATE OR REPLACE FUNCTION public.xroga_op_create(p_owner uuid, p_run uuid, p_key text, p_kind text, p_effect text, p_resource text,
  p_tool_call text, p_parent uuid, p_input jsonb, p_trace text)
RETURNS public.run_operations LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE op public.run_operations;
BEGIN
  INSERT INTO run_operations (owner_id, run_id, idempotency_key, kind, effect, resource_key, tool_call_id, parent_id, input, trace_id)
  VALUES (p_owner, p_run, p_key, p_kind, p_effect, p_resource, p_tool_call, p_parent, p_input, p_trace)
  ON CONFLICT (owner_id, run_id, idempotency_key) DO NOTHING RETURNING * INTO op;
  IF op.id IS NULL THEN
    SELECT * INTO op FROM run_operations WHERE owner_id = p_owner AND run_id = p_run AND idempotency_key = p_key;
  ELSE
    INSERT INTO run_operation_events (operation_id, owner_id, run_id, version, from_status, to_status, fence)
    VALUES (op.id, p_owner, p_run, op.version, NULL, op.status, op.fence);
  END IF;
  RETURN op;
END $$;

-- Claim: only a due queued/retry_scheduled operation of this owner, and only if its parent (if any) succeeded. Raises the fence.
CREATE OR REPLACE FUNCTION public.xroga_op_claim(p_owner uuid, p_op uuid, p_worker text)
RETURNS public.run_operations LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE op public.run_operations;
BEGIN
  UPDATE run_operations o SET status = 'running', worker_id = p_worker, fence = o.fence + 1, version = o.version + 1,
         attempt = o.attempt + 1, updated_at = now()
   WHERE o.id = p_op AND o.owner_id = p_owner AND o.status IN ('queued','retry_scheduled') AND o.next_eligible_at <= now()
     AND (o.parent_id IS NULL OR EXISTS (SELECT 1 FROM run_operations d WHERE d.id = o.parent_id AND d.status = 'succeeded'))
  RETURNING * INTO op;
  IF op.id IS NOT NULL THEN
    INSERT INTO run_operation_events (operation_id, owner_id, run_id, version, from_status, to_status, fence)
    VALUES (op.id, op.owner_id, op.run_id, op.version, 'queued', 'running', op.fence);
  END IF;
  RETURN op;
END $$;

-- Transition: only the holder of the current fence may move a running operation; outcome and event commit together.
-- A stale worker (older fence) changes nothing and gets no row back.
CREATE OR REPLACE FUNCTION public.xroga_op_transition(p_owner uuid, p_op uuid, p_fence bigint, p_to text, p_output jsonb,
  p_failure_class text, p_retry_at timestamptz)
RETURNS public.run_operations LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE op public.run_operations; old text;
BEGIN
  IF p_to NOT IN ('succeeded','failed','retry_scheduled','waiting_for_provider','waiting_for_external_service','waiting_for_browser','waiting_for_dependency','cancelled') THEN
    RAISE EXCEPTION 'invalid target status %', p_to;
  END IF;
  SELECT status INTO old FROM run_operations WHERE id = p_op AND owner_id = p_owner;
  UPDATE run_operations o SET status = p_to, output = COALESCE(p_output, o.output), failure_class = p_failure_class,
         next_eligible_at = CASE WHEN p_to = 'retry_scheduled' THEN COALESCE(p_retry_at, now()) ELSE o.next_eligible_at END,
         version = o.version + 1, updated_at = now(),
         worker_id = CASE WHEN p_to IN ('succeeded','failed','cancelled','retry_scheduled') THEN NULL ELSE o.worker_id END
   WHERE o.id = p_op AND o.owner_id = p_owner AND o.fence = p_fence
     AND o.status IN ('running','waiting_for_provider','waiting_for_external_service','waiting_for_browser','waiting_for_dependency','cancel_requested')
  RETURNING * INTO op;
  IF op.id IS NOT NULL THEN
    INSERT INTO run_operation_events (operation_id, owner_id, run_id, version, from_status, to_status, fence, detail)
    VALUES (op.id, op.owner_id, op.run_id, op.version, old, op.status, op.fence, jsonb_build_object('failure_class', p_failure_class));
  END IF;
  RETURN op;
END $$;
REVOKE ALL ON FUNCTION public.xroga_op_create, public.xroga_op_claim, public.xroga_op_transition FROM PUBLIC, anon, authenticated;
