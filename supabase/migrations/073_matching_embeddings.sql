-- 073: matching embeddings + AI verdict columns (additive, idempotent).
--
-- Recommendation-quality fix: keyword scoring alone recommends hostile CPV
-- families (live bug: an IT/cyber SME was offered fire-extinguisher tenders
-- because "Public sector" appeared in a council's premises list). This adds:
--   * opportunities.embedding — 1536-dim text-embedding-3-small vector,
--     mirroring grants.embedding (migration 065), so opportunity
--     recommendations gain a semantic-fit signal.
--   * organisation_profiles.interest_embedding / interest_hash — cached
--     embedding of the org's "interest document" (profile + knowledge-base
--     voice); the sha256 hash detects change so the vector is only rebuilt
--     when the underlying portrait changes.
--   * opportunity_matches / grant_matches ai_verdict, ai_reason, ai_judged_at —
--     audit trail for the AI relevance-judge pass (gpt-4o-mini), keeping
--     judgements reviewable next to the scores they amend.
-- pgvector is already enabled (document_chunks and grants use vector(1536)).

alter table opportunities
  add column if not exists embedding vector(1536);

alter table organisation_profiles
  add column if not exists interest_embedding vector(1536),
  add column if not exists interest_hash text;

alter table opportunity_matches
  add column if not exists ai_verdict text,
  add column if not exists ai_reason text,
  add column if not exists ai_judged_at timestamptz;

alter table grant_matches
  add column if not exists ai_verdict text,
  add column if not exists ai_reason text,
  add column if not exists ai_judged_at timestamptz;
