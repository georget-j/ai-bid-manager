import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FOCUS_TENDER_FILTER } from "@/lib/focus";
import { listOpportunities } from "@/lib/procurement/data";

type Call = { method: string; query: URLSearchParams; prefer: string };

/** A stand-in database holding `dated` notices with a deadline and `undated` without. */
function fakeDatabase(dated: number, undated: number): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (url: string | URL, init: RequestInit) => {
    const query = new URL(String(url)).searchParams;
    const prefer = new Headers(init.headers).get("prefer") ?? "";
    calls.push({ method: init.method ?? "GET", query, prefer });
    const noDeadline = query.getAll("deadline_at").includes("is.null");
    const size = noDeadline ? undated : dated;
    const offset = Number(query.get("offset") ?? 0);
    const limit = Number(query.get("limit") ?? 1000);
    const rows = Array.from(
      { length: Math.max(0, Math.min(limit, size - offset)) },
      (_, i) => ({ id: `${noDeadline ? "undated" : "dated"}-${offset + i}` }),
    );
    return new Response(init.method === "HEAD" ? null : JSON.stringify(rows), {
      headers: {
        "content-range": `*/${size}`,
        "content-type": "application/json",
      },
    });
  });
  return calls;
}

describe("tender list", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://db.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("never counts the whole table exactly, which times out", async () => {
    const calls = fakeDatabase(0, 0);
    await listOpportunities({});
    await listOpportunities({ status: "active" });
    await listOpportunities({ anyOf: FOCUS_TENDER_FILTER });
    expect(calls.map((c) => c.prefer)).toEqual([
      "count=estimated",
      "count=exact",
      "count=exact",
    ]);
  });

  it("asks for dated and undated open tenders separately", async () => {
    const calls = fakeDatabase(3, 3);
    await listOpportunities({
      status: "active",
      deadline: "open",
      anyOf: FOCUS_TENDER_FILTER,
    });
    for (const { query } of calls) {
      expect(query.getAll("or").join()).not.toContain("deadline_at");
      expect(query.getAll("or").join()).toContain("cpv_search");
      expect(query.get("status")).toBe("eq.active");
      expect(query.get("replaced_by")).toBe("is.null");
    }
  });

  it("pages through dated tenders, then undated ones, without gaps or repeats", async () => {
    fakeDatabase(7, 6);
    const seen: string[] = [];
    for (let offset = 0; offset < 16; offset += 4) {
      const page = await listOpportunities({
        status: "active",
        deadline: "open",
        limit: 4,
        offset,
      });
      expect(page.total).toBe(13);
      seen.push(...page.opportunities.map((o) => o.id));
    }
    expect(seen).toEqual([
      ...Array.from({ length: 7 }, (_, i) => `dated-${i}`),
      ...Array.from({ length: 6 }, (_, i) => `undated-${i}`),
    ]);
  });
});
