-- Keeps what the buyer says about each answer: a page or character limit as well
-- as a word limit, and what the question counts for in the scoring. Also keeps
-- the text of a form a firm uploads, so its answers can use what the form says
-- about the job. Additive, safe to run twice.

alter table opportunity_questions
  add column if not exists page_limit numeric,
  add column if not exists char_limit integer,
  -- As the buyer puts it: "15%", "10 marks", "20% across questions 1 to 3".
  add column if not exists weighting  text;

alter table response_drafts
  add column if not exists source_text text;

-- Page limits used to be saved as words, so "2 sides of A4" became 2 words.
update opportunity_questions set word_limit = null where word_limit < 10;
