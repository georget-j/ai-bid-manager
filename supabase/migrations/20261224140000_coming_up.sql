-- For "Coming up": when a buyer expects to advertise a job it has announced, and
-- which older roofing notices have been read again for the details we didn't keep.
-- Additive, safe to run twice. Nothing is deleted.

alter table opportunities
  add column if not exists expected_at timestamptz,
  add column if not exists details_read_at timestamptz;

comment on column opportunities.expected_at is
  'When the buyer expects to advertise it. Only on early notices.';
comment on column opportunities.details_read_at is
  'When fillInRoofingDetails read this notice again. Empty means it hasn''t.';
