-- User memory (step 1): lasting notes a person keeps so Xroga knows them in every mode.
-- Purely additive: two new tables, no existing table or column changes. Rollback: stop reading them (server flag) and
-- DROP TABLE public.user_memory_items, public.user_memory_settings.
BEGIN;

CREATE TABLE IF NOT EXISTS public.user_memory_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 500),
  kind text NOT NULL DEFAULT 'preference' CHECK (kind IN ('preference', 'rule', 'fact')),
  importance smallint NOT NULL DEFAULT 2 CHECK (importance BETWEEN 1 AND 3),
  scope text NOT NULL DEFAULT 'all' CHECK (scope IN ('all', 'chat', 'builder', 'computer', 'extension')),
  source text NOT NULL DEFAULT 'user' CHECK (source IN ('user', 'suggested')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  archived_at timestamptz
);

CREATE INDEX IF NOT EXISTS user_memory_items_owner_active_idx
  ON public.user_memory_items (user_id, importance DESC, updated_at DESC) WHERE archived_at IS NULL;

-- One row per person who has changed the switch; no row means the default, which is on.
CREATE TABLE IF NOT EXISTS public.user_memory_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_memory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_memory_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_memory_items, public.user_memory_settings FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_memory_items, public.user_memory_settings TO service_role, authenticated;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'user_memory_items' AND policyname = 'Users manage own memory items') THEN
    CREATE POLICY "Users manage own memory items" ON public.user_memory_items
      FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'user_memory_settings' AND policyname = 'Users manage own memory settings') THEN
    CREATE POLICY "Users manage own memory settings" ON public.user_memory_settings
      FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  END IF;
END $$;

COMMIT;
