/**
 * After the bid: key dates on a job the firm won, and what it learned from one it
 * lost.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const org = vi.hoisted(() => ({ id: "org-1" as string | null }));
const db = vi.hoisted(() => ({
  calls: [] as Array<{ table: string; method: string; args: unknown[] }>,
  rows: {} as Record<string, unknown>,
}));
vi.mock("@/lib/org", () => ({ getRequestOrgId: async () => org.id }));
vi.mock("@/lib/procurement/data", () => ({
  getOpportunity: async (id: string) =>
    id === "job-1"
      ? { id, title: "Hall roof", deadline_at: "2099-01-01T12:00:00Z" }
      : null,
}));
vi.mock("@/lib/supabase-service", () => ({
  getServiceSupabase: () => ({
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const method of [
        "select",
        "insert",
        "update",
        "upsert",
        "eq",
        "neq",
        "is",
        "in",
        "order",
        "maybeSingle",
      ]) {
        chain[method] = (...args: unknown[]) => {
          db.calls.push({ table, method, args });
          return chain;
        };
      }
      chain.then = (done: (r: unknown) => unknown) =>
        Promise.resolve({ data: db.rows[table] ?? null, error: null }).then(
          done,
        );
      return chain;
    },
  }),
}));

import { NextRequest } from "next/server";
import { GET as calendar } from "@/app/api/opportunities/[id]/calendar/route";
import { PUT as addDates } from "@/app/api/opportunities/[id]/dates/route";
import { POST as addPastJob } from "@/app/api/opportunities/[id]/past-job/route";
import { PATCH as saveResult } from "@/app/api/opportunities/[id]/result/route";
import {
  addMonths,
  dateLabel,
  datesOnceWon,
  formatNextJobDate,
  nextDate,
  nextJobDate,
  type BidDate,
} from "@/lib/bid-dates";
import {
  EMPTY_RESULT,
  feedbackEmail,
  feedbackRights,
  isAwarded,
  resultsLine,
  sameBuyer,
  type FinishedBid,
} from "@/lib/bid-results";
import { getLastTime } from "@/lib/bid-results-store";

const TODAY = "2027-01-07";
const date = (over: Partial<BidDate>): BidDate => ({
  id: "d",
  opportunity_id: "job-1",
  kind: "start",
  label: "Start on site",
  on_date: "2027-01-12",
  end_date: null,
  at_time: null,
  must_attend: false,
  done_at: null,
  amount: null,
  source_text: null,
  source_document: null,
  ...over,
});
const retention = (over: Partial<BidDate> = {}) =>
  date({
    kind: "retention",
    label: "Money held back is due",
    amount: 4500,
    ...over,
  });
const lost = (reason: NonNullable<FinishedBid["result"]>["reason"]) => ({
  status: "lost" as const,
  result: { ...EMPTY_RESULT, reason },
});
const won = { status: "won" as const, result: null };

const params = { params: Promise.resolve({ id: "job-1" }) };
const send = (method: string, body: unknown) =>
  new NextRequest("http://localhost/x", {
    method,
    body: JSON.stringify(body),
  });
const callsTo = (table: string, method: string) =>
  db.calls.filter((c) => c.table === table && c.method === method);

beforeEach(() => {
  org.id = "org-1";
  db.calls = [];
  db.rows = {};
});

describe("dates on a won job", () => {
  it("leaves the job's dates out of the bid's, and the bid's out of the job's", () => {
    const visit = date({ kind: "site_visit", label: "Site visit" });
    expect(nextDate([date({})], TODAY)).toBeNull();
    expect(nextJobDate([visit], TODAY)).toBeNull();
    expect(datesOnceWon([visit, date({})], TODAY)).toHaveLength(1);
  });

  it("puts money that is overdue before what comes next", () => {
    const next = nextJobDate(
      [date({}), retention({ on_date: "2027-01-04" })],
      TODAY,
    )!;
    expect(next.days).toBe(-3);
    expect(formatNextJobDate(next, TODAY)).toBe(
      "£4,500 held back was due on Monday 4 January. Have you been paid?",
    );
  });

  it("lets go of a job once its dates have gone and it has been paid", () => {
    const past = { on_date: "2027-01-04" };
    expect(
      nextJobDate(
        [date(past), retention({ ...past, done_at: "2027-01-05T09:00:00Z" })],
        TODAY,
      ),
    ).toBeNull();
  });

  it("words the money with or without a sum", () => {
    expect(dateLabel(retention())).toBe("£4,500 held back is due");
    expect(dateLabel(retention({ amount: 1250.5 }))).toBe(
      "£1,250.50 held back is due",
    );
    expect(dateLabel(retention({ amount: null }))).toBe(
      "Money held back is due",
    );
  });

  it("counts months to the end of a shorter one", () => {
    expect(addMonths("2027-08-31", 6)).toBe("2028-02-29");
    expect(addMonths("2027-03-15", 12)).toBe("2028-03-15");
  });

  it("saves several for this firm only, and refuses a date that isn't real", async () => {
    db.rows.bid_dates = [];
    const res = await addDates(
      send("PUT", {
        dates: [
          { kind: "start", on_date: "2027-02-01" },
          { kind: "retention", on_date: "2028-02-01", amount: 4500 },
        ],
      }),
      params,
    );
    expect(res.status).toBe(200);
    const rows = callsTo("bid_dates", "insert")[0].args[0] as object[];
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({
      org_id: "org-1",
      opportunity_id: "job-1",
      amount: 4500,
      label: "Money held back is due",
    });
    const bad = await addDates(
      send("PUT", { dates: [{ kind: "start", on_date: "2027-02-30" }] }),
      params,
    );
    expect(bad.status).toBe(400);
  });

  it("leaves the bid deadline out of a won job's calendar", async () => {
    db.rows.bid_dates = [retention({ on_date: "2099-02-01" })];
    db.rows.bid_pipeline = { status: "won" };
    const file = await (
      await calendar(new NextRequest("http://localhost/x"), params)
    ).text();
    expect(file).toContain("held back is due");
    expect(file).not.toContain("Send your bid");
  });
});

describe("what a lost bid teaches", () => {
  it("waits for three results before saying anything", () => {
    expect(resultsLine([won, lost("price")])).toBeNull();
    expect(resultsLine([won, lost("price"), lost("quality")])).toBe(
      "You've won 1 of 3.",
    );
    expect(resultsLine([won, lost("price"), lost("price")])).toBe(
      "You've won 1 of 3. The usual reason for losing is price (2 times).",
    );
  });

  it("doesn't count a job the buyer called off, or a tie", () => {
    expect(resultsLine([won, won, lost("cancelled")])).toBeNull();
    expect(
      resultsLine([
        lost("price"),
        lost("price"),
        lost("quality"),
        lost("quality"),
      ]),
    ).toBe("You've won 0 of 4.");
  });

  it("knows the same buyer by a slightly different name", () => {
    expect(sameBuyer("Plus Dane Housing Ltd.", "PLUS DANE HOUSING")).toBe(true);
    expect(sameBuyer("Leeds City Council", "Leeds Trinity")).toBe(false);
    expect(sameBuyer(null, null)).toBe(false);
  });

  it("brings back the last result from the same buyer, for this firm only", async () => {
    const row = (id: string, buyer_name: string, result: unknown) => ({
      opportunity_id: id,
      status: "lost",
      result,
      opportunity: { title: id, buyer_name },
    });
    db.rows.bid_pipeline = [
      row("other-buyer", "Leeds", lost("price").result),
      row("nothing-written", "York Council", null),
      row("the-one", "York Council", lost("price").result),
    ];
    const last = await getLastTime("org-1", "job-1", "York Council");
    expect(last?.opportunity_id).toBe("the-one");
    expect(callsTo("bid_pipeline", "eq").map((c) => c.args)).toContainEqual([
      "org_id",
      "org-1",
    ]);
  });

  it("words what the buyer must say for where the job is", () => {
    expect(feedbackRights(false)).toContain("your scores");
    expect(feedbackRights(true)).toContain("30 days");
  });

  it("writes an email with nothing left to fill in when the details are known", () => {
    const job = { title: "Hall roof", buyer: "York Council", firm: "Ace Ltd" };
    expect(feedbackEmail(job)).not.toContain("[");
    expect(feedbackEmail({ ...job, firm: null })).toContain("[your name]");
  });

  it("knows when a result is out", () => {
    expect(isAwarded({ status: "closed", replaced_reason: "awarded" })).toBe(
      true,
    );
    expect(isAwarded({ status: "closed", replaced_reason: "updated" })).toBe(
      false,
    );
  });
});

describe("saving", () => {
  it("holds a result to the firm's own bid", async () => {
    db.rows.bid_pipeline = { id: "b1" };
    const res = await saveResult(send("PATCH", { status: "lost" }), params);
    expect(res.status).toBe(200);
    expect(callsTo("bid_pipeline", "eq").map((c) => c.args)).toEqual([
      ["opportunity_id", "job-1"],
      ["org_id", "org-1"],
    ]);
    db.rows.bid_pipeline = null;
    expect(
      (await saveResult(send("PATCH", { status: "won" }), params)).status,
    ).toBe(404);
    expect((await saveResult(send("PATCH", {}), params)).status).toBe(400);
    org.id = null;
    expect(
      (await saveResult(send("PATCH", { status: "won" }), params)).status,
    ).toBe(401);
  });

  const job = {
    work: "Re-roofed the hall",
    client: "York",
    value: "",
    finished: "",
  };

  it("adds a won job to past jobs once", async () => {
    db.rows.bid_pipeline = { status: "won", client_id: null };
    db.rows.supplier_packs = {
      past_jobs: [{ id: "a", work: "x", client: "y" }],
    };
    expect((await addPastJob(send("POST", job), params)).status).toBe(200);
    const saved = callsTo("supplier_packs", "upsert")[0].args[0] as {
      past_jobs: object[];
    };
    expect(saved.past_jobs[1]).toEqual({
      id: "job-1",
      work: "Re-roofed the hall",
      client: "York",
    });
    db.calls = [];
    db.rows.supplier_packs = { past_jobs: saved.past_jobs };
    expect((await addPastJob(send("POST", job), params)).status).toBe(200);
    expect(callsTo("supplier_packs", "upsert")).toHaveLength(0);
  });

  it("won't add one that wasn't won, or was a client's", async () => {
    for (const bid of [
      { status: "lost", client_id: null },
      { status: "won", client_id: "c1" },
    ]) {
      db.rows.bid_pipeline = bid;
      expect((await addPastJob(send("POST", job), params)).status).toBe(404);
    }
    expect(callsTo("supplier_packs", "upsert")).toHaveLength(0);
  });
});
