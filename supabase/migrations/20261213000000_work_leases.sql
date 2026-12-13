-- Work in progress, seen by all of one person's devices: who is running what, and one save or publish at a time.
-- Purely additive: one new table and one function. Rollback: the web app carries on without them (it falls back to
-- the lock inside one browser); then DROP FUNCTION public.xroga_take_work_lease and DROP TABLE public.xroga_work_leases.
BEGIN;

CREATE TABLE IF NOT EXISTS public.xroga_work_leases (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  resource text NOT NULL CHECK (char_length(resource) BETWEEN 1 AND 300),
  holder text NOT NULL CHECK (char_length(holder) BETWEEN 8 AND 64),
  label text NOT NULL DEFAULT '' CHECK (char_length(label) <= 120),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, resource)
);

ALTER TABLE public.xroga_work_leases ENABLE ROW LEVEL SECURITY;
-- Only the API touches it, for the person it has verified.
REVOKE ALL ON public.xroga_work_leases FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.xroga_work_leases TO service_role;

-- Taken, renewed or refused in one statement, so two devices can never both hold it. Returns who holds it now.
CREATE OR REPLACE FUNCTION public.xroga_take_work_lease(p_user uuid, p_resource text, p_holder text, p_label text)
RETURNS TABLE (holder text, label text) LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  DELETE FROM xroga_work_leases l WHERE l.user_id = p_user AND l.expires_at < now();
  INSERT INTO xroga_work_leases AS l (user_id, resource, holder, label, expires_at)
    VALUES (p_user, p_resource, p_holder, p_label, now() + interval '90 seconds')
    ON CONFLICT (user_id, resource) DO UPDATE SET label = excluded.label, expires_at = excluded.expires_at
    WHERE l.holder = excluded.holder;
  RETURN QUERY SELECT l.holder, l.label FROM xroga_work_leases l WHERE l.user_id = p_user AND l.resource = p_resource;
END $$;

REVOKE ALL ON FUNCTION public.xroga_take_work_lease(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.xroga_take_work_lease(uuid, text, text, text) TO service_role;

COMMIT;
