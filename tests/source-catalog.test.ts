import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  source: {} as Record<string, unknown>,
  refuse: new Set<string>(),
  receipts: [] as string[],
  stored: [] as string[],
  updates: [] as Array<Record<string, unknown>>,
  runs: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/supabase-service", () => ({
  getServiceSupabase: () => ({
    rpc: () => Promise.resolve({ data: 0, error: null }),
    storage: {
      from: () => ({ upload: () => Promise.resolve({ error: null }) }),
    },
    from(table: string) {
      const b = {
        select: () => b,
        eq: () => b,
        in: () => Promise.resolve({ data: [], error: null }),
        single: () => Promise.resolve({ data: state.source, error: null }),
        insert(row: Record<string, unknown>) {
          state.runs.push(row);
          return Promise.resolve({ error: null });
        },
        update(row: Record<string, unknown>) {
          state.updates.push(row);
          return { eq: () => Promise.resolve({ error: null }) };
        },
        upsert(rows: Array<{ source_notice_id: string }>) {
          const ids = rows.map((r) => r.source_notice_id);
          if (table === "raw_notices") {
            state.receipts.push(...ids);
            return Promise.resolve({ error: null });
          }
          const refused = ids.some((id) => state.refuse.has(id));
          if (!refused) state.stored.push(...ids);
          return {
            select: () =>
              Promise.resolve(
                refused
                  ? { data: null, error: { message: "refused" } }
                  : { data: ids.map((id) => ({ id })), error: null },
              ),
          };
        },
      };
      return b;
    },
  }),
}));
vi.mock("@/lib/procurement/alerts", () => ({
  matchAlertsForOpportunities: vi.fn(),
}));

import { fetchSell2WalesMonthBulk } from "@/lib/procurement/connectors/sell2wales-bulk";
import { withoutContacts } from "@/lib/catalog/archive";
import { fetchFeedJson, RateLimitedError } from "@/lib/catalog/feed";
import { sourceState, type SourceHealth } from "@/lib/catalog/health";
import { nextDueAt } from "@/lib/catalog/schedule";
import { contractsFinderConnector } from "@/lib/procurement/connectors/contracts-finder";
import { createProactisFetchSince } from "@/lib/procurement/connectors/proactis";
import { findCopies, type LiveNotice } from "@/lib/procurement/duplicates";
import { syncSource } from "@/lib/procurement/sync";
import type {
  FetchSinceParams,
  ProcurementSourceConnector,
} from "@/lib/procurement/types";

const LAST = "2026-12-01T00:00:00.000Z";

type Page = { ids: string[]; next?: string; partial?: string } | Error;

function connector(pages: Page[]) {
  const asked: FetchSinceParams[] = [];
  const c = {
    sourceName: "find-tender",
    displayName: "Find a Tender",
    baseUrl: "https://x",
    async fetchSince(params: FetchSinceParams) {
      asked.push(params);
      const page = pages[asked.length - 1];
      if (page instanceof Error) throw page;
      return {
        sourceName: "find-tender",
        rawItems: page.ids.map((id) => ({ id })),
        nextCursor: page.next ?? null,
        hasMore: Boolean(page.next),
        fetchedAt: "2026-12-22T00:00:00Z",
        partial: page.partial,
      };
    },
    async normalize(raw: unknown) {
      const { id } = raw as { id: string };
      return [
        {
          sourceName: "find-tender",
          sourceNoticeId: id,
          title: id,
          procurementStage: "tender",
          status: "active",
          cpvCodes: [],
          rawJson: raw,
        },
      ];
    },
  } as ProcurementSourceConnector;
  return { c, asked };
}

beforeEach(() => {
  state.source = { last_successful_sync_at: LAST, cadence_minutes: 60 };
  state.refuse.clear();
  for (const list of [
    state.receipts,
    state.stored,
    state.updates,
    state.runs,
  ]) {
    list.length = 0;
  }
});

describe("a source's place", () => {
  it("moves to the end of the window once everything is read", async () => {
    await syncSource(connector([{ ids: ["a"], next: "p2" }, { ids: ["b"] }]).c);
    expect(state.updates[0].last_successful_sync_at).toBe(
      state.runs[0].window_to,
    );
    expect(state.runs[0]).toMatchObject({ complete: true, stored: 2 });
  });

  it("stays put when the site asks us to slow down part way", async () => {
    await syncSource(
      connector([{ ids: ["a"], next: "p2" }, new RateLimitedError("x")]).c,
    );
    expect(state.updates[0]).toMatchObject({
      last_successful_sync_at: LAST,
      last_cursor: "p2",
      consecutive_failures: 0,
    });
  });

  it("resumes with the end date the walk began with", async () => {
    const began = "2026-12-10T00:00:00.000Z";
    Object.assign(state.source, { last_cursor: "p2", window_to: began });
    const { c, asked } = connector([{ ids: ["b"] }]);
    await syncSource(c);
    expect(asked[0].cursor).toBe("p2");
    expect(state.updates[0].last_successful_sync_at).toBe(began);
  });

  it("stays put when part of a page could not be read", async () => {
    await syncSource(connector([{ ids: ["a"], partial: "type 5 failed" }]).c);
    expect(state.stored).toEqual(["a"]);
    expect(state.updates[0]).toMatchObject({
      last_successful_sync_at: LAST,
      consecutive_failures: 1,
      last_error: "type 5 failed",
    });
  });
});

describe("storing a page", () => {
  it("loses only the notice the database refuses", async () => {
    state.refuse.add("bad");
    await syncSource(connector([{ ids: ["a", "bad", "b"] }]).c);
    expect(state.stored).toEqual(["a", "b"]);
    expect(state.updates[0].last_successful_sync_at).not.toBe(LAST);
  });

  it("leaves no receipt when nothing was stored, so it is read again", async () => {
    for (const id of ["a", "b", "c", "d"]) state.refuse.add(id);
    await syncSource(connector([{ ids: ["a", "b", "c", "d"] }]).c);
    expect(state.receipts).toEqual([]);
    expect(state.updates[0].last_successful_sync_at).toBe(LAST);
  });
});

describe("feeds", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("asks Contracts Finder for dates by the names it recognises", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ releases: [] }));
    vi.stubGlobal("fetch", fetch);
    await contractsFinderConnector.fetchSince({
      from: new Date("2026-12-01T00:00:00Z"),
      to: new Date("2026-12-02T00:00:00Z"),
    });
    const params = new URL(fetch.mock.calls[0][0]).searchParams;
    expect([...params.keys()].sort()).toEqual([
      "limit",
      "publishedFrom",
      "publishedTo",
    ]);
  });

  describe("a Contracts Finder page with no next link", () => {
    const window = {
      from: new Date("2026-11-01T00:00:00Z"),
      to: new Date("2026-11-16T00:00:00Z"),
    };
    const read = async (count: number, cursor?: string) => {
      const releases = Array.from({ length: count }, (_, i) => ({
        id: String(i),
        date: new Date(Date.UTC(2026, 10, 13, 12, 0, i)).toISOString(),
      }));
      vi.stubGlobal(
        "fetch",
        vi.fn().mockImplementation(async () => Response.json({ releases })),
      );
      return contractsFinderConnector.fetchSince({ ...window, cursor });
    };
    const place = (n: number) =>
      `publishedTo=2026-11-16T00:00:00Z|limit=100|nextCursor=${n}`;
    const pageUrl = (n: number) => {
      const url = new URL("https://x.test/Search?limit=100");
      url.searchParams.set("cursor", Buffer.from(place(n)).toString("base64"));
      return url.toString();
    };

    it("is not the end of the list", async () => {
      const page = await read(99, pageUrl(789867));
      expect(page.hasMore).toBe(true);
      expect(page.nextCursor).toBe(pageUrl(789767));
    });

    it("ends the list once a page is empty", async () => {
      const page = await read(0, pageUrl(789767));
      expect(page).toMatchObject({ hasMore: false, nextCursor: null });
    });

    it("carries on by date from a nearly full first page", async () => {
      const page = await read(99);
      const next = new URL(page.nextCursor!).searchParams;
      expect(next.get("publishedTo")).toBe("2026-11-13T12:00:00.000Z");
      expect(next.get("publishedFrom")).toBe("2026-11-01T00:00:00.000Z");
    });

    it("stops at a first page with only a few new notices", async () => {
      expect((await read(5)).hasMore).toBe(false);
    });
  });

  it("waits as long as it is asked to, then carries on", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response("", { status: 429, headers: { "Retry-After": "11" } }),
        )
        .mockResolvedValueOnce(Response.json({ ok: 1 })),
    );
    const got = fetchFeedJson("x", "https://x");
    await vi.advanceTimersByTimeAsync(11_000);
    expect(await got).toEqual({ ok: 1 });
  });

  it("gives up its turn when the wait is too long", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response("", { status: 429, headers: { "Retry-After": "300" } }),
        ),
    );
    await expect(fetchFeedJson("x", "https://x")).rejects.toThrow(
      RateLimitedError,
    );
  });

  it("treats any other refusal as a failure, even part way through", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("bad cursor", { status: 400 })),
    );
    await expect(fetchFeedJson("x", "https://x?cursor=1")).rejects.toThrow(
      "bad cursor",
    );
  });

  it("reports a month where every notice type failed", async () => {
    const fetchSince = createProactisFetchSince({
      sourceName: "sell2wales",
      apiBaseUrl: "https://127.0.0.1:1",
      noticeTypes: [51],
    });
    await expect(
      fetchSince({ from: new Date(), to: new Date() }),
    ).rejects.toThrow("sell2wales");
  });

  it("reports a Welsh month that the backup download couldn't get either", async () => {
    const form = `<option value="2026-12-01 00:00:00|2026-12-22 00:00:00">Dec</option>`;
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: RequestInit) =>
        Promise.resolve(
          new Response(init?.method === "POST" ? "<html>error</html>" : form),
        ),
      ),
    );
    await expect(fetchSell2WalesMonthBulk("12-2026")).rejects.toThrow(
      "7 of 7 notice types",
    );
    await expect(fetchSell2WalesMonthBulk("11-2026")).rejects.toThrow(
      "doesn't offer 11-2026",
    );
  });
});

describe("schedule", () => {
  const now = new Date("2026-12-22T12:00:00Z");
  const minutes = (failures: number, complete: boolean, failed: boolean) =>
    (nextDueAt(now, 60, failures, { complete, failed }).getTime() -
      now.getTime()) /
    60_000;

  it("waits its cadence, resumes a backlog at once and backs off failures", () => {
    expect(minutes(0, true, false)).toBe(60);
    expect(minutes(0, false, false)).toBe(0);
    expect(minutes(0, false, true)).toBe(30);
    expect(minutes(2, false, true)).toBe(120);
    expect(minutes(20, false, true)).toBe(720);
  });

  it("never waits past its cadence for a source that still answers in part", () => {
    const wait = (failures: number) =>
      (nextDueAt(now, 360, failures, {
        complete: false,
        failed: true,
        answered: true,
      }).getTime() -
        now.getTime()) /
      60_000;
    expect(wait(1)).toBe(60);
    expect(wait(5)).toBe(360);
  });

  it("calls a source late only after its schedule and a day have passed", () => {
    const s = (complete_to: string) =>
      ({
        cadence_minutes: 60,
        failures: 0,
        catching_up: false,
        complete_to,
      }) as SourceHealth;
    expect(sourceState(s("2026-12-21T12:00:00Z"), now)).toBe("up to date");
    expect(sourceState(s("2026-12-20T12:00:00Z"), now)).toBe("late");
  });
});

describe("copies of one tender", () => {
  const notice = (over: Partial<LiveNotice>): LiveNotice => ({
    id: "1",
    source_name: "find-tender",
    title: "Roof renewal at Town Hall",
    buyer_name: "Derby City Council",
    deadline_at: "2027-01-10T12:00:00Z",
    procurement_stage: "tender",
    replaced_by: null,
    ...over,
  });

  it("points every copy at the preferred source, whatever the order", () => {
    const copies = findCopies([
      notice({ id: "pro", source_name: "procontract" }),
      notice({ id: "cf", source_name: "contracts-finder" }),
      notice({ id: "fts" }),
    ]);
    expect([...copies]).toEqual([
      ["cf", "fts"],
      ["pro", "fts"],
    ]);
  });

  it("keeps tenders apart when the buyer, deadline or source says so", () => {
    expect(
      findCopies([
        notice({ id: "a" }),
        notice({ id: "b" }),
        notice({
          id: "c",
          source_name: "contracts-finder",
          buyer_name: "Leeds City Council",
        }),
        notice({
          id: "d",
          source_name: "contracts-finder",
          deadline_at: "2027-01-20T12:00:00Z",
        }),
      ]).size,
    ).toBe(0);
  });
});

it("leaves named contacts out of the archive", () => {
  expect(
    withoutContacts({
      parties: [{ name: "Council", contactPoint: { email: "a@b.c" } }],
    }),
  ).toEqual({ parties: [{ name: "Council" }] });
});
