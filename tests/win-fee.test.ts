/**
 * No win, no fee: the arithmetic, and the rules the route must hold to —
 * guests can't sign, a win needs a value, and an invoiced fee is locked.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { NextRequest } from "next/server";
import {
  canChangeOutcome,
  formatPounds,
  winFeeAmount,
  winFeeTerms,
  WIN_FEE_TERMS_VERSION,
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
      for (const op of ["insert", "update"]) {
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
  it("charges 3% whatever the value, to the penny", () => {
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
    expect(text).toContain("3%");
  });

  it("locks the outcome once invoiced", () => {
    expect(canChangeOutcome("due")).toBe(true);
    expect(canChangeOutcome("invoiced")).toBe(false);
    expect(canChangeOutcome("paid")).toBe(false);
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

  it("refuses a win with no value", async () => {
    const { PATCH } = await load();
    for (const award_value of [undefined, 0, -5]) {
      const res = await PATCH(req({ outcome: "won", award_value }), params);
      expect(res.status).toBe(400);
    }
    expect(mocks.writes).toEqual([]);
  });

  it("records a win as a fee due and updates the pipeline", async () => {
    mocks.tables.win_fee_agreements = {
      data: { id: "a1", payment_status: "not-due" },
      error: null,
    };
    const { PATCH } = await load();
    await PATCH(req({ outcome: "won", award_value: 85_000 }), params);
    expect(mocks.writes).toMatchObject([
      {
        table: "win_fee_agreements",
        values: { outcome: "won", award_value: 85_000, payment_status: "due" },
      },
      { table: "bid_pipeline", values: { status: "won" } },
    ]);
  });

  it("won't change a result after invoicing", async () => {
    mocks.tables.win_fee_agreements = {
      data: { id: "a1", payment_status: "invoiced" },
      error: null,
    };
    const { PATCH } = await load();
    expect((await PATCH(req({ outcome: "lost" }), params)).status).toBe(409);
    expect(mocks.writes).toEqual([]);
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

  it("won't let the pipeline board mark a win without its value", async () => {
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
