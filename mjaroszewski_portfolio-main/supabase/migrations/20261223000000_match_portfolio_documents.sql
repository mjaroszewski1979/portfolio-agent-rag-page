-- ============================================================================
-- AI Portfolio Agent — pgvector similarity search for `portfolio_documents`
-- ----------------------------------------------------------------------------
-- Run this once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
-- It is safe to re-run (idempotent).
--
-- Expected table (already populated by the indexing script):
--   public.portfolio_documents (
--     id        bigint generated ... primary key,
--     content   text,
--     metadata  jsonb,
--     embedding vector(768)        -- gemini-embedding-001, output_dimensionality=768
--   )
--
-- The Netlify Function calls this SQL function through PostgREST RPC:
--   POST <SUPABASE_URL>/rest/v1/rpc/match_portfolio_documents
--   { "query_embedding": [...768 floats...], "match_threshold": 0.45, "match_count": 6 }
-- ============================================================================

create extension if not exists vector with schema extensions;

-- Make sure the unqualified `vector` type and `<=>` operator resolve whether
-- pgvector lives in `extensions` (Supabase default) or `public`.
set search_path = public, extensions;

create or replace function public.match_portfolio_documents(
  query_embedding vector(768),
  match_threshold double precision default 0.45,
  match_count integer default 6
)
returns table (
  id bigint,
  content text,
  metadata jsonb,
  similarity double precision
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  select
    pd.id,
    pd.content,
    pd.metadata,
    (1 - (pd.embedding <=> query_embedding))::double precision as similarity
  from public.portfolio_documents pd
  where pd.embedding is not null
    -- Cosine similarity, computed the same way as the indexing embeddings:
    -- both sides were produced by gemini-embedding-001 with output_dimensionality=768.
    and (1 - (pd.embedding <=> query_embedding)) >= match_threshold
  -- Order by the raw distance operator (not the alias) so pgvector can use
  -- the HNSW cosine index below.
  order by pd.embedding <=> query_embedding asc
  limit least(greatest(match_count, 1), 50);
$$;

comment on function public.match_portfolio_documents(vector, double precision, integer)
  is 'Cosine similarity search over portfolio_documents for the portfolio RAG chat (gemini-embedding-001, 768 dims).';

-- Only the backend matters here; do not expose the knowledge base through
-- public/anon RPC calls. The Netlify Function authenticates with the secret key,
-- which uses the service_role Postgres role and bypasses RLS.
revoke all on function public.match_portfolio_documents(vector, double precision, integer) from public;
revoke all on function public.match_portfolio_documents(vector, double precision, integer) from anon;
revoke all on function public.match_portfolio_documents(vector, double precision, integer) from authenticated;
grant execute on function public.match_portfolio_documents(vector, double precision, integer) to service_role;

-- Optional but recommended: cosine-distance HNSW index for fast retrieval.
create index if not exists portfolio_documents_embedding_hnsw_idx
  on public.portfolio_documents
  using hnsw (embedding vector_cosine_ops);

-- Ask PostgREST (Supabase Data API) to pick up the new function immediately.
notify pgrst, 'reload schema';

-- ============================================================================
-- Quick checks after running this migration (optional):
--
--   select count(*) as chunks,
--          count(embedding) as with_embedding,
--          min(vector_dims(embedding)) as min_dims,
--          max(vector_dims(embedding)) as max_dims
--   from public.portfolio_documents;
--
-- Expected: with_embedding = chunks, min_dims = max_dims = 768.
-- If your id column is not bigint, change `id bigint` in the RETURNS TABLE
-- above to match the column type and re-run the function definition.
-- ============================================================================
