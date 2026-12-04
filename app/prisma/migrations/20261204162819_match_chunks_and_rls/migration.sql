-- ─────────────────────────────────────────────────────────────────────────────
-- Objects the Prisma schema language cannot express.
--
-- Prisma models describe tables, columns and indexes. They cannot describe a
-- SQL function, row-level security or a role grant, so this migration carries
-- them as plain SQL. Prisma applies and tracks it like any other migration, so
-- `yarn db:migrate` sets up a database completely and a reset cannot silently
-- lose the search function.
--
-- To change match_chunks() later, add a NEW migration with another
-- CREATE OR REPLACE FUNCTION. Never edit this file once it has been applied:
-- Prisma checksums applied migrations.
--
-- Prerequisite: the `vector` extension, which is enabled on Supabase already
-- and is deliberately not managed by the Prisma schema (see
-- prisma/schema/schema.prisma for why).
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

-- Guarded so this also runs against a plain Postgres instance, where Supabase's
-- `anon` and `authenticated` roles do not exist and an unguarded REVOKE would
-- abort the whole script.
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
