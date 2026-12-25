-- Some buyers only let firms from their own area bid. The notice says so, and the
-- site now does too. Open jobs already stored are read again a few at a time by the
-- timer (lib/procurement/fill-in.ts). Additive, safe to run twice.

alter table opportunities
  add column if not exists local_only text,
  add column if not exists local_only_words text;

comment on column opportunities.local_only is
  'Where a firm has to be based to bid. Empty when anyone can, null when not read for it.';

create index if not exists opportunities_local_only_unread_idx
  on opportunities (published_at desc)
  where local_only is null and status = 'active';
