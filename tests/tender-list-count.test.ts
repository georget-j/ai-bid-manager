import { afterEach, describe, expect, it, vi } from "vitest";
import { FOCUS_TENDER_FILTER } from "@/lib/focus";
import { listOpportunities } from "@/lib/procurement/data";

describe("tender list counts", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("never counts the whole table exactly, which times out", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://db.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test");
    const counts: (string | null)[] = [];
    vi.stubGlobal("fetch", async (_url: unknown, init: RequestInit) => {
      counts.push(new Headers(init.headers).get("prefer"));
      return new Response("[]", {
        headers: { "content-range": "*/0", "content-type": "application/json" },
      });
    });

    await listOpportunities({});
    await listOpportunities({ status: "active", deadline: "open" });
    await listOpportunities({ anyOf: FOCUS_TENDER_FILTER });

    expect(counts).toEqual(["count=estimated", "count=exact", "count=exact"]);
  });
});
