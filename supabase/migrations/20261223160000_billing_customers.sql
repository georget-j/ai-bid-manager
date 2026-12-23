-- Which Stripe customer each company is (additive, idempotent).
--
-- The primary key keeps it to one customer, and so one monthly fee, for each
-- company. Stripe holds the plan itself: see lib/billing.ts. There is no policy,
-- so only the server can read or write it. An org that has a customer can't be
-- deleted from under it, because Stripe would go on charging the card.

create table if not exists billing_customers (
  org_id             uuid primary key references orgs(id) on delete restrict,
  stripe_customer_id text not null unique,
  created_at         timestamptz not null default now()
);

alter table billing_customers enable row level security;
