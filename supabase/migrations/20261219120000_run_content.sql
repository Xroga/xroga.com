-- Large run content (instructions, tool results, text parts, turns) stored in verified chunks instead of being cut at a fixed size.
-- Additive: nothing existing is changed. A piece of content is open while chunks arrive and sealed once the chunk count and the
-- SHA-256 of the whole text have been verified; only sealed content can be read, and only by its owner within its run.
CREATE TABLE IF NOT EXISTS public.run_content (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  run_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','sealed')),
  chunk_count integer,
  total_chars bigint,
  sha256 text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sealed_at timestamptz
);
CREATE INDEX IF NOT EXISTS run_content_run_idx ON public.run_content (owner_id, run_id);
CREATE TABLE IF NOT EXISTS public.run_content_chunks (
  content_id uuid NOT NULL REFERENCES public.run_content(id) ON DELETE CASCADE,
  idx integer NOT NULL CHECK (idx >= 0),
  data text NOT NULL,
  PRIMARY KEY (content_id, idx)
);
ALTER TABLE public.run_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.run_content_chunks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.run_content, public.run_content_chunks FROM PUBLIC, anon, authenticated;
