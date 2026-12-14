-- Computers a person lets Xroga reach over the internet, and the steps waiting for them. See docs/xroga/rfc-computer-devices.md.
-- Purely additive: two new tables, only the server reads them. Rollback: XROGA_COMPUTER_CONNECT=off, then
-- DROP TABLE public.xroga_computer_jobs, public.xroga_computer_devices.
BEGIN;

CREATE TABLE IF NOT EXISTS public.xroga_computer_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  system text NOT NULL CHECK (system IN ('Windows', 'Mac', 'Linux')),
  -- Only the hash of the computer's key is kept.
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS xroga_computer_devices_owner_idx ON public.xroga_computer_devices (user_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS public.xroga_computer_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_id uuid NOT NULL REFERENCES public.xroga_computer_devices(id) ON DELETE CASCADE,
  tool text NOT NULL,
  -- Arguments and result are emptied once delivered; what stays is who ran which tool on which computer, and when.
  args jsonb,
  approved boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed', 'cancelled')),
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz,
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS xroga_computer_jobs_waiting_idx ON public.xroga_computer_jobs (device_id, created_at) WHERE status IN ('queued', 'running');

ALTER TABLE public.xroga_computer_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.xroga_computer_jobs ENABLE ROW LEVEL SECURITY;
-- No policy: browsers and signed-in people reach these only through the server.
REVOKE ALL ON public.xroga_computer_devices, public.xroga_computer_jobs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.xroga_computer_devices, public.xroga_computer_jobs TO service_role;

COMMIT;
