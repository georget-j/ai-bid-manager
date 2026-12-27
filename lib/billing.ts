// £20 a month for each company, taken by Stripe.
//
// Stripe is the record of who has paid. We only store which Stripe customer a
// company is, and ask Stripe when it matters, so there is no copy to go stale
// and no webhook to set up. Setting STRIPE_SECRET_KEY switches charging on.
// Without it everything is free.

import { PRODUCT_NAME } from "@/lib/product";
import { NextResponse } from "next/server";
import Stripe from "stripe";
import { isOperatorAccount } from "@/lib/admin-auth";
import { billingPath, PRICE, PRICE_PENCE } from "@/lib/price";
import { getServiceSupabase } from "@/lib/supabase-service";

export function isBillingEnabled(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

function stripe(): Stripe {
  return new Stripe(process.env.STRIPE_SECRET_KEY!, {
    timeout: 10_000,
    maxNetworkRetries: 1,
  });
}

/** Can use what the fee pays for. Stripe retries a failed card for a while. */
const PAID: Stripe.Subscription.Status[] = ["active", "trialing", "past_due"];
/** Still open, so the company must sort this one out, not start a second. */
const OPEN: Stripe.Subscription.Status[] = [...PAID, "unpaid", "paused"];

export interface Plan {
  /** none: nothing open. late: payment failed, still working. stopped: unpaid. */
  state: "none" | "active" | "late" | "stopped";
  /** When it next renews, or ends if `ending`. */
  date: string | null;
  ending: boolean;
}

const NO_PLAN: Plan = { state: "none", date: null, ending: false };

function isMissing(error: unknown): boolean {
  return (
    error instanceof Stripe.errors.StripeError &&
    error.code === "resource_missing"
  );
}

async function getCustomerId(orgId: string): Promise<string | null> {
  const { data, error } = await getServiceSupabase()
    .from("billing_customers")
    .select("stripe_customer_id")
    .eq("org_id", orgId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.stripe_customer_id ?? null;
}

async function getCustomerPlan(customerId: string): Promise<Plan> {
  let subscriptions: Stripe.Subscription[];
  try {
    const list = await stripe().subscriptions.list({
      customer: customerId,
      status: "all",
      limit: 100,
    });
    subscriptions = list.data;
  } catch (error) {
    // The customer was deleted, or belongs to a test key used earlier.
    if (isMissing(error)) return NO_PLAN;
    throw error;
  }
  const current =
    subscriptions.find((s) => PAID.includes(s.status)) ??
    subscriptions.find((s) => OPEN.includes(s.status));
  if (!current) return NO_PLAN;

  const end = current.cancel_at ?? current.items.data[0]?.current_period_end;
  return {
    state: !PAID.includes(current.status)
      ? "stopped"
      : current.status === "past_due"
        ? "late"
        : "active",
    date: end ? new Date(end * 1000).toISOString() : null,
    ending: current.cancel_at_period_end || current.cancel_at !== null,
  };
}

export async function getPlan(orgId: string): Promise<Plan> {
  const customerId = await getCustomerId(orgId);
  return customerId ? getCustomerPlan(customerId) : NO_PLAN;
}

/** Whether this company can download its documents. */
export async function canDownload(orgId: string | null): Promise<boolean> {
  if (!isBillingEnabled() || (await isOperatorAccount())) return true;
  if (!orgId) return false;
  const customerId = await getCustomerId(orgId);
  if (!customerId) return false;
  try {
    const { state } = await getCustomerPlan(customerId);
    return state === "active" || state === "late";
  } catch (error) {
    // Stripe being down must not cost a customer a tender deadline.
    console.error(
      "[billing] couldn't check a plan, letting it through:",
      error,
    );
    return true;
  }
}

/** Null if the company can download, otherwise the response to send back. */
export async function requirePlan(
  request: Request,
  orgId: string | null,
): Promise<NextResponse | null> {
  if (await canDownload(orgId)) return null;
  // A clicked link shows the page that explains it, not a page of JSON.
  if (request.headers.get("sec-fetch-dest") === "document") {
    return NextResponse.redirect(new URL(billingPath(), request.url), 303);
  }
  return NextResponse.json(
    {
      error: `Downloads are part of the ${PRICE} a month plan. Start it under Your plan.`,
      code: "plan-required",
    },
    { status: 402 },
  );
}

/** Another account for the same registered company that is already paying. */
async function companyAlreadyPays(orgId: string): Promise<boolean> {
  const supabase = getServiceSupabase();
  const { data: own } = await supabase
    .from("organisation_profiles")
    .select("company_number")
    .eq("org_id", orgId)
    .maybeSingle();
  const number = own?.company_number?.trim();
  if (!number) return false;

  const { data: same, error } = await supabase
    .from("organisation_profiles")
    .select("org_id")
    .eq("company_number", number)
    .neq("org_id", orgId)
    .limit(50);
  if (error) throw new Error(error.message);
  if (!same?.length) return false;

  const { data: customers, error: customersError } = await supabase
    .from("billing_customers")
    .select("stripe_customer_id")
    .in(
      "org_id",
      same.map((row) => row.org_id),
    );
  if (customersError) throw new Error(customersError.message);
  const plans = await Promise.all(
    (customers ?? []).map((c) => getCustomerPlan(c.stripe_customer_id)),
  );
  return plans.some((plan) => plan.state !== "none");
}

async function getOrCreateCustomer(
  orgId: string,
  email: string,
): Promise<string> {
  const saved = await getCustomerId(orgId);
  if (saved) {
    try {
      const customer = await stripe().customers.retrieve(saved);
      if (!customer.deleted) return saved;
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
  }
  const { data: profile } = await getServiceSupabase()
    .from("organisation_profiles")
    .select("name")
    .eq("org_id", orgId)
    .maybeSingle();
  // Metadata only, so two people clicking at once send identical requests and
  // the shared key gives both the same customer.
  const customer = await stripe().customers.create(
    { metadata: { org_id: orgId } },
    { idempotencyKey: `customer-${orgId}-${saved ?? "first"}` },
  );
  await stripe().customers.update(customer.id, {
    email,
    ...(profile?.name?.trim() ? { name: profile.name.trim() } : {}),
  });
  const { error } = await getServiceSupabase()
    .from("billing_customers")
    .upsert({ org_id: orgId, stripe_customer_id: customer.id });
  if (error) throw new Error(error.message);
  return customer.id;
}

/** The £20 price in Stripe, made the first time it is needed. */
async function getPriceId(): Promise<string> {
  const lookupKey = `company-monthly-${PRICE_PENCE}`;
  const { data } = await stripe().prices.list({
    lookup_keys: [lookupKey],
    active: true,
    limit: 1,
  });
  if (data[0]) return data[0].id;
  const price = await stripe().prices.create(
    {
      currency: "gbp",
      unit_amount: PRICE_PENCE,
      recurring: { interval: "month" },
      lookup_key: lookupKey,
      product_data: { name: `${PRODUCT_NAME}, one company` },
    },
    { idempotencyKey: `price-${lookupKey}` },
  );
  return price.id;
}

/** Stripe's page for changing the card, seeing invoices and cancelling. */
async function portalUrl(customer: string, returnUrl: string): Promise<string> {
  const { data } = await stripe().billingPortal.configurations.list({
    active: true,
    limit: 1,
  });
  const configuration =
    data[0] ??
    (await stripe().billingPortal.configurations.create({
      features: {
        customer_update: {
          enabled: true,
          allowed_updates: ["email", "name", "address"],
        },
        invoice_history: { enabled: true },
        payment_method_update: { enabled: true },
        subscription_cancel: { enabled: true, mode: "at_period_end" },
      },
    }));
  const session = await stripe().billingPortal.sessions.create({
    customer,
    configuration: configuration.id,
    return_url: returnUrl,
  });
  return session.url;
}

async function checkoutUrl(
  customer: string,
  origin: string,
  returnTo: string | null,
): Promise<string> {
  // Closing any earlier payment page stops two of them both being paid.
  const { data: open } = await stripe().checkout.sessions.list({
    customer,
    status: "open",
    limit: 100,
  });
  for (const session of open) {
    await stripe().checkout.sessions.expire(session.id);
  }
  const next = returnTo ? `&next=${encodeURIComponent(returnTo)}` : "";
  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    customer,
    line_items: [{ price: await getPriceId(), quantity: 1 }],
    success_url: `${origin}/billing?paid=1${next}`,
    cancel_url: `${origin}${billingPath(returnTo ?? undefined)}`,
  });
  if (!session.url) throw new Error("Stripe gave no payment page");
  return session.url;
}

/**
 * Where to send a company to pay, or to manage the plan it already has. This is
 * what keeps it to one fee for each company.
 */
export async function billingUrl(input: {
  orgId: string;
  email: string;
  origin: string;
  returnTo: string | null;
}): Promise<{ url: string } | { error: string }> {
  const { orgId, email, origin, returnTo } = input;
  const saved = await getCustomerId(orgId);
  if (saved && (await getCustomerPlan(saved)).state !== "none") {
    return { url: await portalUrl(saved, `${origin}/billing`) };
  }
  if (await companyAlreadyPays(orgId)) {
    return {
      error:
        "Your company already has a plan, so you don't need another. Ask whoever set it up to invite you from their Team page.",
    };
  }
  const customer = await getOrCreateCustomer(orgId, email);
  return { url: await checkoutUrl(customer, origin, returnTo) };
}
