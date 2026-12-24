/**
 * £20 a month, one fee for each company: nothing is charged until Stripe is set
 * up, downloads need a plan, and a company can't end up paying twice.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PRICE, PRICE_PENCE, safePath } from "@/lib/price";

type Sub = {
  status: string;
  cancel_at: number | null;
  cancel_at_period_end: boolean;
  items: { data: { current_period_end: number }[] };
};

const mocks = vi.hoisted(() => ({
  operator: false,
  /** org id → Stripe customer id */
  customers: {} as Record<string, string>,
  /** org id → company number */
  companies: {} as Record<string, string>,
  subscriptions: {} as Record<string, unknown[]>,
  stripeDown: false,
  calls: [] as { name: string; args: unknown[] }[],
  openSessions: [] as { id: string }[],
}));

vi.mock("@/lib/admin-auth", () => ({
  isOperatorAccount: async () => mocks.operator,
}));

vi.mock("@/lib/supabase-service", () => ({
  getServiceSupabase: () => ({
    from(table: string) {
      let rows: Record<string, unknown>[] =
        table === "billing_customers"
          ? Object.entries(mocks.customers).map(([org_id, id]) => ({
              org_id,
              stripe_customer_id: id,
            }))
          : Object.entries(mocks.companies).map(([org_id, company_number]) => ({
              org_id,
              company_number,
              name: "Hartwell Roofing",
            }));
      const chain = {
        select: () => chain,
        limit: () => chain,
        eq: (k: string, v: unknown) => {
          rows = rows.filter((r) => r[k] === v);
          return chain;
        },
        neq: (k: string, v: unknown) => {
          rows = rows.filter((r) => r[k] !== v);
          return chain;
        },
        in: (k: string, v: unknown[]) => {
          rows = rows.filter((r) => v.includes(r[k]));
          return chain;
        },
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        upsert: async (row: { org_id: string; stripe_customer_id: string }) => {
          mocks.customers[row.org_id] = row.stripe_customer_id;
          return { error: null };
        },
        then: (ok: (v: unknown) => unknown) =>
          Promise.resolve({ data: rows, error: null }).then(ok),
      };
      return chain;
    },
  }),
}));

vi.mock("stripe", () => {
  class StripeError extends Error {
    code?: string;
  }
  const record =
    (name: string, result: (...args: never[]) => unknown) =>
    async (...args: unknown[]) => {
      if (mocks.stripeDown) throw new Error("Stripe is down");
      mocks.calls.push({ name, args });
      return result(...(args as never[]));
    };
  class Stripe {
    static errors = { StripeError };
    subscriptions = {
      list: record("subscriptions.list", (q: { customer: string }) => {
        const data = mocks.subscriptions[q.customer];
        if (data) return { data };
        const error = new StripeError("No such customer");
        error.code = "resource_missing";
        throw error;
      }),
    };
    customers = {
      retrieve: record("customers.retrieve", (id: string) => {
        if (mocks.subscriptions[id]) return { id };
        const error = new StripeError("No such customer");
        error.code = "resource_missing";
        throw error;
      }),
      create: record("customers.create", () => ({ id: "cus_new" })),
      update: record("customers.update", () => ({})),
    };
    prices = {
      list: record("prices.list", () => ({ data: [] })),
      create: record("prices.create", () => ({ id: "price_1" })),
    };
    checkout = {
      sessions: {
        list: record("sessions.list", () => ({ data: mocks.openSessions })),
        expire: record("sessions.expire", () => ({})),
        create: record("sessions.create", () => ({ url: "https://pay.test" })),
      },
    };
    billingPortal = {
      configurations: {
        list: record("configurations.list", () => ({ data: [{ id: "bpc" }] })),
      },
      sessions: {
        create: record("portal.create", () => ({ url: "https://portal.test" })),
      },
    };
  }
  return { default: Stripe };
});

import { billingUrl, canDownload, getPlan, requirePlan } from "@/lib/billing";

const sub = (status: string, over: Partial<Sub> = {}): Sub => ({
  status,
  cancel_at: null,
  cancel_at_period_end: false,
  items: { data: [{ current_period_end: 1_800_000_000 }] },
  ...over,
});
const called = (name: string) => mocks.calls.filter((c) => c.name === name);
const start = (orgId = "org-1") =>
  billingUrl({
    orgId,
    email: "dan@example.com",
    origin: "https://site.test",
    returnTo: "/opportunities/1/rfp",
  });

beforeEach(() => {
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
  Object.assign(mocks, {
    operator: false,
    customers: {},
    companies: {},
    subscriptions: {},
    stripeDown: false,
    calls: [],
    openSessions: [],
  });
});
afterEach(() => vi.unstubAllEnvs());

describe("downloads", () => {
  it("are free until Stripe is set up", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    expect(await canDownload("org-1")).toBe(true);
  });

  it("need a plan once it is", async () => {
    expect(await canDownload("org-1")).toBe(false);
    mocks.customers["org-1"] = "cus_1";
    for (const [status, allowed] of [
      ["active", true],
      ["past_due", true],
      ["unpaid", false],
      ["canceled", false],
      ["incomplete", false],
    ] as const) {
      mocks.subscriptions["cus_1"] = [sub(status)];
      expect(await canDownload("org-1"), status).toBe(allowed);
    }
  });

  it("stay open to the people who run the site", async () => {
    mocks.operator = true;
    expect(await canDownload("org-1")).toBe(true);
  });

  it("don't stop for a customer when Stripe is down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.stripeDown = true;
    mocks.customers["org-1"] = "cus_1";
    expect(await canDownload("org-1")).toBe(true);
    expect(await canDownload("org-2")).toBe(false);
  });

  it("send a clicked link to the plan page, and anything else a 402", async () => {
    const link = await requirePlan(
      new Request("https://site.test/api/x", {
        headers: { "sec-fetch-dest": "document" },
      }),
      "org-1",
    );
    expect(link?.status).toBe(303);
    expect(link?.headers.get("location")).toBe("https://site.test/billing");
    const call = await requirePlan(
      new Request("https://site.test/api/x"),
      "org-1",
    );
    expect(call?.status).toBe(402);
  });
});

describe("one company, one fee", () => {
  it("charges £20 a month and comes back to the tender", async () => {
    expect(await start()).toEqual({ url: "https://pay.test" });
    expect(PRICE).toBe("£20");
    expect(called("prices.create")[0].args[0]).toMatchObject({
      currency: "gbp",
      unit_amount: PRICE_PENCE,
      recurring: { interval: "month" },
    });
    expect(called("sessions.create")[0].args[0]).toMatchObject({
      mode: "subscription",
      customer: "cus_new",
      line_items: [{ price: "price_1", quantity: 1 }],
      success_url:
        "https://site.test/billing?paid=1&next=%2Fopportunities%2F1%2Frfp",
    });
    expect(mocks.customers["org-1"]).toBe("cus_new");
  });

  it("opens the existing plan instead of selling a second", async () => {
    mocks.customers["org-1"] = "cus_1";
    for (const status of ["active", "past_due", "unpaid", "paused"]) {
      mocks.subscriptions["cus_1"] = [sub("canceled"), sub(status)];
      expect(await start(), status).toEqual({ url: "https://portal.test" });
    }
    expect(called("sessions.create")).toHaveLength(0);
  });

  it("closes an earlier payment page, so only one can be paid", async () => {
    mocks.openSessions = [{ id: "cs_old" }];
    await start();
    expect(called("sessions.expire")[0].args[0]).toBe("cs_old");
  });

  it("won't charge a second account for the same company number", async () => {
    mocks.companies = { "org-1": "01234567", "org-2": "01234567" };
    mocks.customers["org-2"] = "cus_2";
    mocks.subscriptions["cus_2"] = [sub("active")];
    expect(await start()).toHaveProperty("error");
    expect(called("sessions.create")).toHaveLength(0);

    mocks.subscriptions["cus_2"] = [sub("canceled")];
    expect(await start()).toHaveProperty("url");
  });

  it("starts again when the saved customer isn't in this Stripe account", async () => {
    mocks.customers["org-1"] = "cus_from_test_key";
    expect(await start()).toEqual({ url: "https://pay.test" });
    expect(mocks.customers["org-1"]).toBe("cus_new");
  });
});

describe("the plan page", () => {
  it("says when a cancelled plan ends", async () => {
    mocks.customers["org-1"] = "cus_1";
    mocks.subscriptions["cus_1"] = [
      sub("active", { cancel_at_period_end: true }),
    ];
    expect(await getPlan("org-1")).toEqual({
      state: "active",
      ending: true,
      date: new Date(1_800_000_000_000).toISOString(),
    });
  });

  it("only sends people back to pages on this site", () => {
    expect(safePath("/opportunities/1/rfp?a=1#b")).toBe(
      "/opportunities/1/rfp?a=1#b",
    );
    for (const bad of [
      "//evil.test",
      "/\\evil.test",
      "/\t/evil.test",
      "https://evil.test",
      "",
      null,
    ])
      expect(safePath(bad), String(bad)).toBeNull();
  });
});
