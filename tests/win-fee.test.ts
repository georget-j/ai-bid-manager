/**
 * No win, no fee: the arithmetic, and the rules the route must hold to —
 * guests can't sign, only a won tender can have payments, and a recorded
 * payment fixes the result.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { NextRequest } from "next/server";
import {
  canChangeOutcome,
  formatPounds,
  totalFees,
  winFeeAmount,
  winFeeTerms,
  WIN_FEE_TERMS_VERSION,
  type WinFeePaymentRow,
} from "@/lib/win-fee";

const mocks = vi.hoisted(() => ({
  user: null as null | {
    id: string;
    email: string;
    user_metadata: Record<string, unknown>;
  },
  orgId: "org-1" as string | null,
  tables: {} as Record<string, { data: unknown; error: unknown }>,
  writes: [] as { table: string; op: string; values: unknown }[],
}));

vi.mock("@/lib/org", () => ({
  getRequestOrgId: async () => mocks.orgId,
  requireOrgRole: async () => null,
}));
vi.mock("@/lib/supabase-server", () => ({
  getAuthUser: async () => mocks.user,
}));
function client() {
  return {
    from(table: string) {
      const result = mocks.tables[table] ?? { data: null, error: null };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const chain: any = {
        then: (ok: (v: unknown) => unknown) => Promise.resolve(result).then(ok),
      };
      for (const m of ["select", "eq", "in"]) chain[m] = () => chain;
      for (const m of ["single", "maybeSingle"]) chain[m] = async () => result;
      for (const op of ["insert", "update", "delete"]) {
        chain[op] = (values: unknown) => {
          mocks.writes.push({ table, op, values });
          return chain;
        };
      }
      return chain;
    },
  };
}
vi.mock("@/lib/supabase-service", () => ({ getServiceSupabase: client }));
vi.mock("@/lib/supabase", () => ({ getServiceSupabase: client }));

const params = { params: Promise.resolve({ id: "opp-1" }) };
const req = (body: unknown) =>
  new Request("http://test.local", {
    method: "POST",
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
const payment = (fee_amount: string, fee_status = "due") =>
  ({ id: fee_amount, fee_amount, fee_status }) as WinFeePaymentRow;
const signature = {
  signatory_name: "Sam Taylor",
  signatory_role: "Director",
  accepted: true,
  terms_version: WIN_FEE_TERMS_VERSION,
};

beforeEach(() => {
  vi.stubEnv("WIN_FEE_ENABLED", "true");
  mocks.user = { id: "u1", email: "sam@example.com", user_metadata: {} };
  mocks.orgId = "org-1";
  mocks.writes = [];
  mocks.tables = {
    opportunities: {
      data: { title: "Scaffold", buyer_name: "Council", value_amount: 1000 },
      error: null,
    },
  };
});
afterEach(() => vi.unstubAllEnvs());

describe("fee arithmetic", () => {
  it("charges 3% whatever the amount, to the penny", () => {
    expect(winFeeAmount(100_000)).toBe(3_000);
    expect(winFeeAmount(12_345_678)).toBe(370_370.34);
    expect(winFeeAmount(0.5)).toBe(0.02);
    expect(winFeeAmount(33.35)).toBe(1); // 1.0005
  });

  it("honours the rate that was agreed", () => {
    expect(winFeeAmount(1000, 250)).toBe(25);
  });

  it("formats whole pounds and pence", () => {
    expect(formatPounds("3000")).toBe("£3,000");
    expect(formatPounds(370370.34)).toBe("£370,370.34");
  });

  it("names the tender and rate in the terms", () => {
    const text = winFeeTerms({ title: "Scaffold", buyerName: null }).join(" ");
    expect(text).toContain('"Scaffold"');
    expect(text).toContain("3% of each payment you receive");
  });

  it("adds up fees by status without rounding drift", () => {
    const rows = [payment("0.10"), payment("0.20"), payment("5.00", "paid")];
    expect(totalFees(rows)).toBe(5.3);
    expect(totalFees(rows, "due")).toBe(0.3);
    expect(totalFees([])).toBe(0);
  });

  it("fixes the result once a payment is recorded", () => {
    expect(canChangeOutcome([])).toBe(true);
    expect(canChangeOutcome([payment("1.00")])).toBe(false);
  });
});

describe("win-fee route", () => {
  const load = () => import("@/app/api/opportunities/[id]/win-fee/route");

  it("is off unless enabled", async () => {
    vi.stubEnv("WIN_FEE_ENABLED", "");
    const { GET, POST } = await load();
    expect(await (await GET(req({}), params)).json()).toEqual({
      enabled: false,
    });
    expect((await POST(req(signature), params)).status).toBe(404);
  });

  it("won't let a guest sign", async () => {
    mocks.user!.user_metadata = { is_guest: true };
    const { POST } = await load();
    expect((await POST(req(signature), params)).status).toBe(403);
    expect(mocks.writes).toEqual([]);
  });

  it("needs the box ticked and the current terms", async () => {
    const { POST } = await load();
    expect(
      (await POST(req({ ...signature, accepted: false }), params)).status,
    ).toBe(400);
    expect(
      (await POST(req({ ...signature, terms_version: "old" }), params)).status,
    ).toBe(409);
    expect(mocks.writes).toEqual([]);
  });

  it("stores the rate, wording and signer", async () => {
    const { POST } = await load();
    expect((await POST(req(signature), params)).status).toBe(201);
    expect(mocks.writes[0]).toMatchObject({
      table: "win_fee_agreements",
      op: "insert",
      values: {
        org_id: "org-1",
        fee_rate_bps: 300,
        accepted_email: "sam@example.com",
        terms_text: expect.stringContaining("Scaffold"),
      },
    });
  });

  it("records a win, with or without a contract value", async () => {
    mocks.tables.win_fee_agreements = {
      data: { id: "a1", payments: [] },
      error: null,
    };
    const { PATCH } = await load();
    await PATCH(req({ outcome: "won", award_value: 85_000 }), params);
    await PATCH(req({ outcome: "won" }), params);
    expect(mocks.writes).toMatchObject([
      {
        table: "win_fee_agreements",
        values: { outcome: "won", award_value: 85_000 },
      },
      { table: "bid_pipeline", values: { status: "won" } },
      { table: "win_fee_agreements", values: { award_value: null } },
      { table: "bid_pipeline" },
    ]);
    const bad = await PATCH(req({ outcome: "won", award_value: 0 }), params);
    expect(bad.status).toBe(400);
  });

  it("won't change a win once a payment is recorded", async () => {
    mocks.tables.win_fee_agreements = {
      data: { id: "a1", payments: [payment("30.00")] },
      error: null,
    };
    const { PATCH } = await load();
    expect((await PATCH(req({ outcome: "lost" }), params)).status).toBe(409);
    expect(mocks.writes).toEqual([]);
  });
});

describe("payments route", () => {
  const load = () =>
    import("@/app/api/opportunities/[id]/win-fee/payments/route");
  const agreement = (outcome: string) => {
    mocks.tables.win_fee_agreements = {
      data: { id: "a1", fee_rate_bps: 250, outcome },
      error: null,
    };
  };
  const paid = { received_on: "2026-01-31", amount: 12_500 };

  it("records a payment at the rate that was agreed", async () => {
    agreement("won");
    const { POST } = await load();
    expect((await POST(req(paid), params)).status).toBe(201);
    expect(mocks.writes).toMatchObject([
      {
        table: "win_fee_payments",
        op: "insert",
        values: {
          ...paid,
          agreement_id: "a1",
          org_id: "org-1",
          fee_rate_bps: 250,
        },
      },
    ]);
  });

  it("refuses a payment on a tender that wasn't won", async () => {
    agreement("pending");
    const { POST } = await load();
    expect((await POST(req(paid), params)).status).toBe(409);
    expect(mocks.writes).toEqual([]);
  });

  it("refuses a bad amount or date", async () => {
    agreement("won");
    const { POST } = await load();
    for (const bad of [
      { amount: 0 },
      { amount: -1 },
      { amount: "12" },
      { received_on: "" },
      { received_on: "2999-01-01" },
    ]) {
      const res = await POST(req({ ...paid, ...bad }), params);
      expect(res.status).toBe(400);
    }
    expect(mocks.writes).toEqual([]);
  });

  it("only removes a payment whose fee isn't invoiced", async () => {
    // The delete matches nothing when the fee is invoiced or isn't theirs.
    const { DELETE } =
      await import("@/app/api/opportunities/[id]/win-fee/payments/[paymentId]/route");
    const p = { params: Promise.resolve({ id: "opp-1", paymentId: "p1" }) };
    expect((await DELETE(req({}), p)).status).toBe(409);
    mocks.tables.win_fee_payments = { data: { id: "p1" }, error: null };
    expect((await DELETE(req({}), p)).status).toBe(200);
  });
});

describe("routes that depend on the agreement", () => {
  it("blocks export until the terms are agreed", async () => {
    const { GET } =
      await import("@/app/api/opportunities/[id]/export-response/route");
    const res = await GET(req({}), params);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("win-fee-agreement-required");
  });

  it("won't let the pipeline board mark a win on its own", async () => {
    mocks.tables.bid_pipeline = {
      data: { id: "p1", org_id: "org-1", opportunity_id: "opp-1" },
      error: null,
    };
    mocks.tables.win_fee_agreements = {
      data: { outcome: "pending" },
      error: null,
    };
    const { PATCH } = await import("@/app/api/pipeline/[id]/route");
    const p = { params: Promise.resolve({ id: "p1" }) };
    expect((await PATCH(req({ status: "won" }), p)).status).toBe(409);
    expect((await PATCH(req({ status: "submitted" }), p)).status).toBe(200);
  });
});
