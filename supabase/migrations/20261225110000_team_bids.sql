-- For firms with several people on a bid: who is writing each answer, who signs
-- answers off, and which are signed off. Additive, safe to run twice.

alter table opportunity_questions
  -- A colleague's user id. Empty means anyone.
  add column if not exists assigned_to uuid,
  add column if not exists signed_off_by uuid,
  add column if not exists signed_off_at timestamptz,
  -- What the person checking wants changed.
  add column if not exists sent_back_note text;

alter table bid_pipeline
  -- Who signs answers off on this bid. Empty means nobody has to.
  add column if not exists checked_by uuid;

-- Signing off is for the words that were read. Answers are changed from several
-- places, so the database takes the sign-off away whichever one it was.
create or replace function clear_sign_off()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.ai_draft is distinct from old.ai_draft
      or new.answer_status is distinct from old.answer_status)
     and new.signed_off_at is not distinct from old.signed_off_at then
    new.signed_off_by := null;
    new.signed_off_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists opportunity_questions_clear_sign_off
  on opportunity_questions;
create trigger opportunity_questions_clear_sign_off
  before update on opportunity_questions
  for each row execute function clear_sign_off();
