-- ─────────────────────────────────────────────────────────────────────────────
-- match_chunks + lockdown — SQL with no Prisma schema equivalent.
--
-- Prisma authors the migrations in this repo; nothing is committed ahead of it.
-- But a pgvector similarity function and row-level security cannot be expressed
-- in the schema language, so this fragment is kept here and appended to the
-- migration Prisma generates. See prisma/manual/README.md for the two steps.
--
-- Once appended, Prisma applies and tracks it like any other migration SQL.
-- ─────────────────────────────────────────────────────────────────────────────

-- match_chunks: cosine similarity lookup.
--
-- pgvector's `<=>` is cosine DISTANCE in [0, 2], so similarity is 1 - distance,
-- in [-1, 1] with 1 being identical.
--
-- `similarity_threshold` is the first of two filters that make "I can only
-- answer questions about Aryan" possible: an off-topic question returns zero
-- rows, and the API refuses rather than inventing an answer. Callers may pass
-- only (query_embedding, k).
--
-- The 0.6 default is measured, not guessed — `yarn calibrate` reports it. It is
-- the app's default too, so a manual psql call behaves like the API. Note that
-- this filter alone cannot stop prompt injection: those prompts measure *above*
-- the weakest genuine questions, so the answer prompt is the second filter.
CREATE OR REPLACE FUNCTION public.match_chunks(
  query_embedding      vector(768),
  k                    int   DEFAULT 5,
  similarity_threshold float DEFAULT 0.6
)
RETURNS TABLE (
  id         bigint,
  source     text,
  content    text,
  similarity float
)
LANGUAGE sql
STABLE
-- Pin the search path so the function cannot be hijacked by a caller-set one.
SET search_path = public, extensions
AS $$
  SELECT
    c.id,
    c.source,
    c.content,
    1 - (c.embedding <=> query_embedding) AS similarity
  FROM public.chunks c
  WHERE 1 - (c.embedding <=> query_embedding) >= similarity_threshold
  ORDER BY c.embedding <=> query_embedding
  LIMIT k;
$$;

-- Lockdown.
--
-- Supabase auto-exposes public tables and functions over PostgREST using the
-- anon key. Nothing here should ever be reachable that way: the API talks to
-- Postgres directly, and the browser never touches the database.
--
-- RLS with zero policies denies everything to anon/authenticated. The app and
-- the ingest CLI connect as the table owner, which bypasses RLS.
ALTER TABLE public.chunks ENABLE ROW LEVEL SECURITY;

-- Guarded so this migration also runs against a plain Postgres instance, where
-- Supabase's `anon` and `authenticated` roles do not exist and an unguarded
-- REVOKE would abort the whole migration.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.chunks FROM anon;
    REVOKE ALL ON FUNCTION public.match_chunks(vector, int, float) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.chunks FROM authenticated;
    REVOKE ALL ON FUNCTION public.match_chunks(vector, int, float) FROM authenticated;
  END IF;
END
$$;
