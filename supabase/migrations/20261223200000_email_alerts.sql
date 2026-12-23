-- Morning emails about new roofing tenders. Additive, safe to run twice.
--
-- Both tables are for the server only: row level security is on and there are no
-- policies. The token is what lets someone confirm or stop from an email, so a
-- workspace must not be able to read it, or to mark an address as confirmed.

create table if not exists email_alerts (
  org_id        uuid primary key references orgs(id) on delete cascade,
  email         text not null,
  -- Region names as on the profile. Empty means the whole UK.
  regions       text[] not null default '{}',
  token         uuid not null unique default gen_random_uuid(),
  -- waiting: asked, and the person hasn't pressed the button in the email yet.
  status        text not null default 'waiting' check (status in ('waiting', 'on', 'off')),
  -- When the owner of the address agreed. Cleared if they stop from an email.
  confirmed_at  timestamptz,
  -- Tenders published before this day are never sent.
  on_since      timestamptz,
  -- When we last sent a confirmation email, to limit how many an address gets.
  asked_at      timestamptz,
  last_sent_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists email_alerts_email_idx on email_alerts (email, asked_at);
alter table email_alerts enable row level security;

-- What each workspace has been told about, so nothing is sent twice.
create table if not exists email_alert_sends (
  org_id          uuid not null references email_alerts(org_id) on delete cascade,
  opportunity_id  uuid not null references opportunities(id) on delete cascade,
  sent_at         timestamptz not null default now(),
  primary key (org_id, opportunity_id)
);

create index if not exists email_alert_sends_opportunity_idx
  on email_alert_sends (opportunity_id);
alter table email_alert_sends enable row level security;
