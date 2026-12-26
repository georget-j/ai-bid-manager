-- Finding the open jobs to read again went through every old one first and ran out of
-- time. This index holds only the jobs that can be asked for, by last day. The new
-- column also needs measuring, or the database guesses that hardly any are unread.
-- Changes no data. Safe to run twice.

drop index if exists opportunities_local_only_unread_idx;

create index if not exists opportunities_unread_open_idx
  on opportunities (deadline_at)
  where local_only is null
    and status = 'active'
    and source_name = 'find-tender'
    and replaced_by is null
    and added_by_org_id is null;

analyze opportunities;
