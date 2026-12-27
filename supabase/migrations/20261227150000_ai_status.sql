-- Whether OpenAI is refusing us, so an operator can be told. Additive, safe to run
-- twice.

create table if not exists ai_status (
  id             text primary key,
  -- Null while the AI works.
  stopped_at     timestamptz,
  last_failed_at timestamptz,
  -- credit, limit or key: see lib/ai-stopped.ts.
  reason         text,
  -- The OpenAI page where it can be put right.
  fix_url        text
);

insert into ai_status (id) values ('openai') on conflict (id) do nothing;

-- Only the service role reads it, so there is no policy.
alter table ai_status enable row level security;
