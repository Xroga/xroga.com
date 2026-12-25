-- A chat answer still being written, seen by every server: a dropped connection can rejoin it, and Stop can end it,
-- whichever server the person reaches. The text is sealed by the API with a key made from the turn id, which only the
-- person's browser and the server hold; this table keeps a hash of that id, so its rows cannot be read on their own.
-- Rows are short-lived: ten minutes after the last write they are no longer returned, and the next write or the
-- maintenance sweep removes them.
-- Purely additive: one new table and four functions. Rollback: the API carries on without them (a turn is then known
-- to its own server only, as before); then DROP the four functions and the table.
BEGIN;

CREATE TABLE IF NOT EXISTS public.xroga_chat_turns (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  turn_hash text NOT NULL CHECK (turn_hash ~ '^[0-9a-f]{64}$'),
  sealed text CHECK (char_length(sealed) <= 3000000),
  finished boolean NOT NULL DEFAULT false,
  stop_requested boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, turn_hash)
);
CREATE INDEX IF NOT EXISTS xroga_chat_turns_updated_idx ON public.xroga_chat_turns (updated_at);

ALTER TABLE public.xroga_chat_turns ENABLE ROW LEVEL SECURITY;
-- Only the API touches it, for the person it has verified.
REVOKE ALL ON public.xroga_chat_turns FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.xroga_chat_turns TO service_role;

-- The server writing the answer says it is alive, and what is written so far. Returns whether Stop was pressed.
-- A finished turn stays as it finished.
CREATE OR REPLACE FUNCTION public.xroga_beat_chat_turn(p_user uuid, p_turn text, p_sealed text, p_finished boolean)
RETURNS boolean LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_stop boolean;
BEGIN
  DELETE FROM xroga_chat_turns t WHERE t.user_id = p_user AND t.updated_at < now() - interval '10 minutes';
  INSERT INTO xroga_chat_turns AS t (user_id, turn_hash, sealed, finished) VALUES (p_user, p_turn, p_sealed, p_finished)
    ON CONFLICT (user_id, turn_hash) DO UPDATE SET sealed = CASE WHEN excluded.finished THEN excluded.sealed ELSE coalesce(excluded.sealed, t.sealed) END,
      finished = excluded.finished, updated_at = now()
    WHERE NOT t.finished
    RETURNING t.stop_requested INTO v_stop;
  RETURN coalesce(v_stop, false);
END $$;

-- What another server needs to carry the answer on. `alive` is false when the server writing it has gone quiet.
CREATE OR REPLACE FUNCTION public.xroga_read_chat_turn(p_user uuid, p_turn text)
RETURNS TABLE (sealed text, finished boolean, alive boolean) LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT t.sealed, t.finished, t.finished OR t.updated_at > now() - interval '20 seconds'
  FROM xroga_chat_turns t WHERE t.user_id = p_user AND t.turn_hash = p_turn AND t.updated_at > now() - interval '10 minutes';
$$;

-- Stop, from any server. True when a running answer was told to stop.
CREATE OR REPLACE FUNCTION public.xroga_stop_chat_turn(p_user uuid, p_turn text)
RETURNS boolean LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  UPDATE xroga_chat_turns t SET stop_requested = true
    WHERE t.user_id = p_user AND t.turn_hash = p_turn AND NOT t.finished AND NOT t.stop_requested AND t.updated_at > now() - interval '20 seconds';
  RETURN FOUND;
END $$;

-- The maintenance sweep: removes what is past its ten minutes, for everyone. Returns only how many.
CREATE OR REPLACE FUNCTION public.xroga_sweep_chat_turns()
RETURNS integer LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_gone integer;
BEGIN
  DELETE FROM xroga_chat_turns t WHERE t.updated_at < now() - interval '10 minutes';
  GET DIAGNOSTICS v_gone = ROW_COUNT;
  RETURN v_gone;
END $$;

REVOKE ALL ON FUNCTION public.xroga_beat_chat_turn(uuid, text, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.xroga_read_chat_turn(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.xroga_stop_chat_turn(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.xroga_sweep_chat_turns() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.xroga_beat_chat_turn(uuid, text, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.xroga_read_chat_turn(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.xroga_stop_chat_turn(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.xroga_sweep_chat_turns() TO service_role;
NOTIFY pgrst, 'reload schema';

COMMIT;
