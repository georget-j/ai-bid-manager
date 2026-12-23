-- 090: A firm's supplier pack (additive, idempotent).
--
-- What a firm needs to join a supplier list, beyond its business profile: its
-- branding, how it works (the statements its policies are built from), past jobs
-- and safety record. One row per firm. The branding also goes on its tender
-- responses.
--
--   practices       – ids from lib/supplier-pack/policies.ts the firm said it does
--   own_policies    – policy ids the firm already has its own version of
--   documents_ready – ids from lib/supplier-pack/checklist.ts it has to hand
--   past_jobs       – [{client, work, value?, finished?, contact_name?, contact_details?}]
--   list_progress   – {"<manual_sources.url>": "applied" | "joined"}
--   logo_png        – base64, re-encoded and shrunk in the browser

create table if not exists supplier_packs (
  org_id               uuid primary key references orgs(id) on delete cascade,
  brand_colour         text check (brand_colour ~ '^#[0-9a-f]{6}$'),
  logo_png             text check (length(logo_png) <= 700000),
  responsible_person   text,
  responsible_role     text,
  practices            text[] not null default '{}',
  own_policies         text[] not null default '{}',
  documents_ready      text[] not null default '{}',
  past_jobs            jsonb not null default '[]',
  reportable_accidents integer check (reportable_accidents >= 0),
  enforcement_action   boolean,
  list_progress        jsonb not null default '{}',
  updated_at           timestamptz not null default now()
);

alter table supplier_packs enable row level security;

drop policy if exists "supplier_packs_read" on supplier_packs;
create policy "supplier_packs_read" on supplier_packs
  for select to authenticated
  using (
    org_id in (select org_id from org_memberships where user_id = auth.uid())
  );
