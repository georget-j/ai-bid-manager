-- 074: Keep files a firm uploads for a tender private to that firm
-- (additive, idempotent)
--
-- Migration 040 links every tender file to the shared tender, on the basis that
-- it is public buyer material. That holds for files fetched from the buyer's
-- links, but not for files a firm uploads by hand: another firm bidding for the
-- same tender would get questions, and file names, from the upload.
--
-- Uploads now link here, per firm. Buyer files stay in
-- opportunity_tender_documents.

create table if not exists org_tender_documents (
  org_id             uuid not null references orgs(id) on delete cascade,
  opportunity_id     uuid not null references opportunities(id) on delete cascade,
  tender_document_id uuid not null references tender_documents(id) on delete cascade,
  title              text,
  created_at         timestamptz not null default now(),
  primary key (org_id, opportunity_id, tender_document_id)
);

alter table org_tender_documents enable row level security;

drop policy if exists "org_tender_documents_read" on org_tender_documents;
create policy "org_tender_documents_read"
  on org_tender_documents for select
  to authenticated
  using (
    org_id in (
      select om.org_id from org_memberships om where om.user_id = auth.uid()
    )
  );

-- Earlier uploads didn't record who made them. The firms whose questions came
-- from the file are the ones that have been using it, so they keep it.
insert into org_tender_documents (org_id, opportunity_id, tender_document_id, title)
select distinct on (q.org_id, q.opportunity_id, q.source_document_id)
  q.org_id, q.opportunity_id, q.source_document_id, l.title
from opportunity_questions q
join opportunity_tender_documents l
  on l.opportunity_id = q.opportunity_id
 and l.tender_document_id = q.source_document_id
where l.source_url like 'upload://%'
on conflict do nothing;

-- Signed-in users could read every stored file's text, uploads included.
drop policy if exists "tender_documents_read" on tender_documents;
create policy "tender_documents_read"
  on tender_documents for select
  to authenticated
  using (url not like 'upload://%');

drop policy if exists "otd_read" on opportunity_tender_documents;
create policy "otd_read"
  on opportunity_tender_documents for select
  to authenticated
  using (coalesce(source_url, '') not like 'upload://%');
