-- The search for announced programmes that name a roof read every announcement's
-- full text, which took the database 4 to 8 seconds. This index holds only the ones
-- that do. The words must match widerProgrammes in lib/local-buyers.ts exactly.
-- Changes no data. Safe to run twice.

drop index if exists opportunities_announced_idx;

create index if not exists opportunities_announced_roofs_idx
  on opportunities (published_at)
  where procurement_stage = 'planning'
    and replaced_by is null
    and description ~* '\yroof(s|ing)?\y';
