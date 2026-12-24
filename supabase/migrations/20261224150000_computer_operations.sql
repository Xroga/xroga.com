-- What the computer agent did, kept for the person it worked for: one row for each step, wait and answer, with its time.
-- Plain names only ("Wrote report.xlsx"): never a command, a file's text, a result, typed text or a picture.
-- Purely additive: one new table, only the server reads it. Rollback: DROP TABLE public.xroga_computer_operations.
BEGIN;

CREATE TABLE IF NOT EXISTS public.xroga_computer_operations (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  run_id uuid NOT NULL,
  seq integer NOT NULL CHECK (seq >= 0),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  what text NOT NULL DEFAULT '' CHECK (char_length(what) <= 200),
  state text NOT NULL CHECK (state IN ('done', 'failed', 'stopped')),
  started_at timestamptz NOT NULL,
  ms integer NOT NULL CHECK (ms >= 0),
  PRIMARY KEY (user_id, run_id, seq)
);
CREATE INDEX IF NOT EXISTS xroga_computer_operations_recent_idx ON public.xroga_computer_operations (user_id, started_at DESC);

ALTER TABLE public.xroga_computer_operations ENABLE ROW LEVEL SECURITY;
-- No policy: browsers and signed-in people reach this only through the server.
REVOKE ALL ON public.xroga_computer_operations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.xroga_computer_operations TO service_role;

COMMIT;
