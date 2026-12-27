/**
 * What can knock a firm out of a tender: a must-have it falls short on, and the
 * dates before the deadline.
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
    id === "job-1" ? { id, title: "Hall roof", deadline_at: null } : null,
  getOrgProfile: async () => null,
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
        "delete",
        "eq",
        "in",
        "not",
        "order",
        "single",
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

import {
  formatNext,
  formatWhen,
  mergeTenderDates,
  nextDate,
  nextMoment,
  planDates,
  sortDates,
  toTenderDate,
  type BidDate,
  type ReadDate,
} from "@/lib/bid-dates";
import { saveTenderDates } from "@/lib/bid-dates-store";
import { bidCalendar, ukMoment } from "@/lib/calendar";
import {
  checkMustHaves,
  mustHaveSummary,
  type MustHave,
  type MustHaveRow,
} from "@/lib/must-haves";
import { POST as addDate } from "@/app/api/opportunities/[id]/dates/route";
import { PATCH as changeDate } from "@/app/api/opportunities/[id]/dates/[dateId]/route";
import { GET as getCalendar } from "@/app/api/opportunities/[id]/calendar/route";
import { POST as answerMustHave } from "@/app/api/opportunities/[id]/must-haves/route";

const TODAY = "2027-01-04";

const need = (m: Partial<MustHave>): MustHave => ({
  kind: "other",
  amount: null,
  names: [],
  or_equivalent: false,
  can_get_later: false,
  label: "Something",
  ...m,
});
const row = (id: string, ...must_haves: MustHave[]): MustHaveRow => ({
  id,
  must_haves,
});
const firm = {
  insurance: { public_liability: { amount: 5_000_000 } },
  annual_turnover: 900_000,
  accreditations: ["CHAS Advanced"],
  certifications: ["ISO 9001:2015", "ISO 14001 (applied)"],
  memberships: [],
};
const check = (rows: MustHaveRow[], deadline: string | null = null) =>
  checkMustHaves(rows, firm, { today: TODAY, deadline });

describe("must-haves", () => {
  it("says cover falls short, by how much", () => {
    const [item] = check([
      row("q", need({ kind: "public_liability", amount: 10_000_000 })),
    ])!;
    expect(item).toMatchObject({
      label: "£10 million public liability cover",
      status: "short",
      detail: "They want £10 million and you have £5 million.",
    });
  });

  it("softens it when the buyer lets the firm get cover later", () => {
    const [item] = check([
      row(
        "q",
        need({
          kind: "public_liability",
          amount: 10_000_000,
          can_get_later: true,
        }),
      ),
    ])!;
    expect(item.status).toBe("later");
  });

  it("never fails a firm on something it hasn't told us", () => {
    const items = check([
      row(
        "q",
        need({ kind: "professional_indemnity", amount: 1_000_000 }),
        need({ kind: "accreditation", names: ["NFRC"] }),
        need({ kind: "turnover" }),
        need({ label: "Three similar roofs" }),
      ),
    ])!;
    expect(items.map((i) => i.status)).toEqual([
      "check",
      "check",
      "check",
      "check",
    ]);
  });

  it("matches certificates however they are written", () => {
    const status = (names: string[]) =>
      check([row("q", need({ kind: "accreditation", names }))])![0].status;
    expect(status(["ISO9001"])).toBe("meets");
    expect(status(["Constructionline Gold", "CHAS"])).toBe("meets");
    expect(status(["SSIP"])).toBe("meets");
    expect(status(["ISO 45001"])).toBe("check");
    const [belfast] = checkMustHaves(
      [row("q", need({ kind: "accreditation", names: ["SSIP"] }))],
      { ...firm, accreditations: ["Safe-T-Cert"] },
      { today: TODAY, deadline: null },
    )!;
    expect(belfast.status).toBe("meets");
    expect(status(["ISO 14001"])).toBe("check");
    expect(status(["Constructionline Gold"])).toBe("check");
  });

  it("asks about a policy that runs out before the deadline", () => {
    const [item] = checkMustHaves(
      [row("q", need({ kind: "public_liability", amount: 5_000_000 }))],
      {
        ...firm,
        insurance: {
          public_liability: { amount: 5_000_000, expires_at: "2027-01-10" },
        },
      },
      { today: TODAY, deadline: "2027-01-20T12:00:00Z" },
    )!;
    expect(item.status).toBe("check");
  });

  it("counts the higher figure when the tender gives two", () => {
    const items = check([
      row("notice", need({ kind: "public_liability", amount: 5_000_000 })),
      row("doc", need({ kind: "public_liability", amount: 10_000_000 })),
    ])!;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ questionId: "doc", status: "short" });
  });

  it("lists the same thing once when the notice and documents both ask", () => {
    const local = need({ label: "Based in Greater Manchester" });
    expect(check([row("notice", local), row("doc", local)])).toHaveLength(1);
  });

  it("takes the firm's word, until the figure changes", () => {
    const rows = (amount: number): MustHaveRow[] => [
      {
        ...row("q", need({ kind: "public_liability", amount })),
        must_answers: { "public_liability|10000000": "yes" },
      },
    ];
    expect(check(rows(10_000_000))![0].status).toBe("meets");
    expect(check(rows(20_000_000))![0].status).toBe("short");
  });

  it("says nothing when the tender hasn't been read for them", () => {
    expect(check([{ id: "q", must_haves: null }])).toBeNull();
    expect(check([])).toBeNull();
    expect(check([row("q")])).toEqual([]);
  });

  it("sums up in one line", () => {
    const items = check([
      row(
        "q",
        need({ kind: "public_liability", amount: 10_000_000 }),
        need({ kind: "accreditation", names: ["CHAS"] }),
        need({}),
      ),
    ])!;
    expect(mustHaveSummary(items)).toBe(
      "You meet 1 of 3 must-haves. 1 falls short. 1 to check.",
    );
  });
});

const read = (d: Partial<ReadDate>): ReadDate => ({
  kind: "site_visit",
  label: "Site visit",
  date: "2027-01-12",
  end_date: null,
  time: null,
  must_attend: false,
  quote: "Visits are on 12 January 2027.",
  ...d,
});

describe("dates read from a tender", () => {
  it("drops a date the buyer's words don't hold", () => {
    expect(toTenderDate(read({}), "ITT")?.on_date).toBe("2027-01-12");
    expect(toTenderDate(read({ date: "2027-01-13" }), "ITT")).toBeNull();
    expect(toTenderDate(read({ date: "2027-02-30" }), "ITT")).toBeNull();
  });

  it("keeps a visit with no date, and nothing else without one", () => {
    const quote = "Visits by arrangement.";
    expect(toTenderDate(read({ date: null, quote }), null)?.tender_key).toBe(
      "site_visit|none",
    );
    expect(
      toTenderDate(read({ kind: "questions", date: null, quote }), null),
    ).toBeNull();
  });

  it("counts the stricter one when the notice and documents differ", () => {
    const merged = mergeTenderDates([
      toTenderDate(
        read({ date: null, must_attend: true, quote: "A visit is mandatory." }),
        "ITT",
      )!,
      toTenderDate(read({}), "Notice")!,
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({
      on_date: "2027-01-12",
      must_attend: true,
    });
  });

  it("leaves the firm's changes alone when the tender is read again", () => {
    const saved = (id: string, tender_key: string, x = {}) => ({
      id,
      tender_key,
      edited: false,
      hidden: false,
      done_at: null,
      ...x,
    });
    const plan = planDates(
      [
        saved("same", "site_visit|2027-01-12"),
        saved("gone", "questions|2027-01-05"),
        saved("mine", "questions|2027-01-06", { edited: true }),
        saved("off", "questions|2027-01-07", { hidden: true }),
      ],
      [
        toTenderDate(read({}), null)!,
        toTenderDate(
          read({
            kind: "questions",
            date: "2027-01-07",
            quote: "by 7 January",
          }),
          null,
        )!,
      ],
      true,
    );
    expect(plan.insert).toEqual([]);
    expect(plan.update.map((u) => u.id)).toEqual(["same"]);
    expect(plan.deleteIds).toEqual(["gone"]);
    expect(planDates([saved("gone", "x")], [], false).deleteIds).toEqual([]);
  });
});

const date = (d: Partial<BidDate>): BidDate => ({
  id: "d",
  opportunity_id: "job-1",
  kind: "site_visit",
  label: "Site visit",
  on_date: "2027-01-12",
  end_date: null,
  at_time: null,
  must_attend: false,
  done_at: null,
  amount: null,
  source_text: null,
  source_document: null,
  ...d,
});

describe("the next date", () => {
  it("is the soonest one still to do", () => {
    const next = nextDate(
      [
        date({}),
        date({ label: "Passed", on_date: "2027-01-02" }),
        date({
          kind: "other",
          label: "Done",
          on_date: "2027-01-05",
          done_at: "x",
        }),
        date({ label: "Last day for questions", on_date: "2027-01-06" }),
      ],
      TODAY,
    )!;
    expect(formatNext(next, TODAY)).toBe(
      "Last day for questions in 2 days (Wednesday 6 January)",
    );
  });

  it("stops asking about other visit days after one visit", () => {
    const days = [date({ done_at: "x" }), date({ on_date: "2027-01-14" })];
    expect(nextDate(days, TODAY)).toBeNull();
  });

  it("goes by the last day once a run of days has begun", () => {
    const run = date({ on_date: "2027-01-02", end_date: "2027-01-08" });
    expect(nextDate([run], TODAY)?.day).toBe("2027-01-08");
  });

  it("mentions a visit to arrange only if the firm must go", () => {
    expect(nextDate([date({ on_date: null })], TODAY)).toBeNull();
    const next = nextDate([date({ on_date: null, must_attend: true })], TODAY)!;
    expect(formatNext(next, TODAY)).toBe("Site visit: no date yet");
  });

  it("moves a bid up when it comes before the deadline", () => {
    const next = nextDate([date({})], TODAY);
    expect(nextMoment("2027-02-01T12:00:00Z", next)).toMatch(/^2027-01-12/);
    expect(nextMoment("2027-01-08T12:00:00Z", next)).toMatch(/^2027-01-08/);
    expect(nextMoment(null, null)).toBeNull();
  });

  it("lists what's left first and what's done last", () => {
    const order = sortDates(
      [
        date({ id: "done", done_at: "x" }),
        date({ id: "passed", on_date: "2027-01-01" }),
        date({ id: "undated", on_date: null }),
        date({ id: "later", on_date: "2027-01-20" }),
        date({ id: "sooner" }),
      ],
      TODAY,
    ).map((d) => d.id);
    expect(order).toEqual(["sooner", "later", "undated", "passed", "done"]);
  });

  it("writes days and times as a person would", () => {
    expect(formatWhen(date({ at_time: "14:30:00" }), TODAY)).toBe(
      "Tuesday 12 January, 2.30pm",
    );
    expect(formatWhen(date({ end_date: "2027-01-14" }), TODAY)).toBe(
      "Tuesday 12 January to Thursday 14 January",
    );
  });
});

describe("the calendar file", () => {
  const now = new Date("2027-01-04T09:00:00Z");
  const file = (dates: BidDate[]) =>
    bidCalendar(
      {
        id: "job-1",
        title: "Hall roof, phase 1",
        deadline: "2027-02-01T12:00:00Z",
        url: "https://example.com/opportunities/job-1",
        dates,
      },
      now,
    );

  it("has what's still to come, with a reminder", () => {
    const ics = file([
      date({ at_time: "10:00" }),
      date({ id: "done", kind: "other", label: "Done", done_at: "x" }),
      date({ id: "old", label: "Old", on_date: "2027-01-01" }),
    ]);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain("DTSTART:20270112T100000Z");
    expect(ics).toContain("SUMMARY:Site visit: Hall roof\\, phase 1");
    expect(ics).toContain("SUMMARY:Send your bid: Hall roof\\, phase 1");
    expect(ics).toContain("TRIGGER:-P1D");
  });

  it("leaves out other visit days once the firm has been", () => {
    const ics = file([date({ done_at: "x" }), date({ on_date: "2027-01-14" })]);
    expect(ics).not.toContain("SUMMARY:Site visit");
  });

  it("ends an all-day run the day after its last day", () => {
    const ics = file([date({ end_date: "2027-01-14" })]);
    expect(ics).toContain("DTSTART;VALUE=DATE:20270112");
    expect(ics).toContain("DTEND;VALUE=DATE:20270115");
  });

  it("keeps lines short enough", () => {
    const ics = file([date({ source_text: "Bring boots £ ".repeat(20) })]);
    for (const line of ics.split("\r\n")) {
      expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    }
  });

  it("allows for summer time", () => {
    expect(ukMoment("2027-07-01", "10:00").toISOString()).toBe(
      "2027-07-01T09:00:00.000Z",
    );
    expect(ukMoment("2027-07-01", "00:30").toISOString()).toBe(
      "2027-06-30T23:30:00.000Z",
    );
  });
});

describe("saving", () => {
  const params = (p: object) => ({ params: Promise.resolve(p) }) as never;
  const request = (body: object) =>
    new Request("http://x", {
      method: "POST",
      body: JSON.stringify(body),
    }) as never;
  const heldToFirm = (table: string) =>
    db.calls.some(
      (c) =>
        c.table === table &&
        c.method === "eq" &&
        c.args[0] === "org_id" &&
        c.args[1] === "org-1",
    );

  beforeEach(() => {
    org.id = "org-1";
    db.calls = [];
    db.rows = {};
  });

  it("adds a date to the firm's own list", async () => {
    db.rows.bid_dates = date({});
    const res = await addDate(
      request({ kind: "site_visit", on_date: "2027-01-12" }),
      params({ id: "job-1" }),
    );
    expect(res.status).toBe(200);
    expect(db.calls.find((c) => c.method === "insert")?.args[0]).toMatchObject({
      org_id: "org-1",
      opportunity_id: "job-1",
      label: "Site visit",
    });
  });

  it("refuses a date with no day, and a job that isn't there", async () => {
    const add = (body: object, id = "job-1") =>
      addDate(request(body), params({ id }));
    expect((await add({ kind: "site_visit", on_date: null })).status).toBe(400);
    expect(
      (await add({ kind: "site_visit", on_date: "2027-02-30" })).status,
    ).toBe(400);
    expect(
      (await add({ kind: "site_visit", on_date: "2027-01-12" }, "nope")).status,
    ).toBe(404);
  });

  it("only changes the firm's own rows", async () => {
    db.rows.bid_dates = date({});
    await changeDate(
      request({ done: true }),
      params({ id: "job-1", dateId: "d" }),
    );
    expect(heldToFirm("bid_dates")).toBe(true);
    // Ticking off isn't an edit, so the tender can still move the date.
    const [change] = db.calls.find((c) => c.method === "update")!.args;
    expect(change).not.toHaveProperty("edited");

    db.calls = [];
    db.rows = {};
    await saveTenderDates("org-1", "job-1", [], true);
    expect(heldToFirm("bid_dates")).toBe(true);
  });

  it("keeps a yes without touching when the answer was last saved", async () => {
    db.rows.opportunity_questions = { must_answers: { a: "no" } };
    await answerMustHave(
      request({ question_id: "q", key: "b", answer: "yes" }),
      params({ id: "job-1" }),
    ).catch(() => null);
    expect(db.calls.find((c) => c.method === "update")?.args[0]).toEqual({
      must_answers: { a: "no", b: "yes" },
    });
    expect(heldToFirm("opportunity_questions")).toBe(true);
  });

  it("turns away someone with no account", async () => {
    org.id = null;
    const res = await getCalendar(request({}), params({ id: "job-1" }));
    expect(res.status).toBe(401);
  });
});
