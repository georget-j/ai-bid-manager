/**
 * Supplier lists that keep themselves current: which official notices count as a
 * list, what a later notice changes, and when a buyer's page counts as changed.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  listUpdate,
  newListRow,
  readListNotice,
  readRound,
  recordListNotices,
  roundUpdate,
  type KnownList,
} from "@/lib/catalog/list-notices";
import {
  checkListPages,
  isDue,
  meaningfulText,
  pageResult,
  pageToCheck,
  robotsAllow,
  type PageRow,
} from "@/lib/catalog/list-pages";
import { normalizeOcdsRelease } from "@/lib/procurement/normalizers/ocds";

const web = vi.hoisted(() => ({ pages: {} as Record<string, Response> }));
vi.mock("@/lib/safe-fetch", () => ({
  safeFetch: (url: string) =>
    Promise.resolve(
      web.pages[url]?.clone() ?? new Response("", { status: 404 }),
    ),
}));

// Shapes copied from real Find a Tender releases, cut down.
function notice({
  id = "100000-2027",
  type,
  date = "2027-01-10",
  tag = ["tender"],
  ...tender
}: Record<string, unknown> & { id?: string; type?: string; date?: string }) {
  return {
    ocid: "ocds-h6vhtk-0aaaaa",
    id,
    date: `${date}T09:00:00Z`,
    tag,
    parties: [
      {
        id: "b",
        name: "Anytown Council",
        roles: ["buyer"],
        address: { region: "UKE42" },
      },
    ],
    tender: {
      title: "Building works",
      description: "Repairs, painting and roofing.",
      mainProcurementCategory: "works",
      ...(type && { documents: [{ id, noticeType: type }] }),
      ...tender,
    },
  };
}
const read = (raw: unknown, known = false) =>
  readListNotice(raw, normalizeOcdsRelease(raw, "find-tender"), () => known);

const market = (endDate?: string) => ({
  techniques: {
    hasDynamicPurchasingSystem: true,
    frameworkAgreement: { period: { endDate } },
  },
});

describe("which notices are supplier lists", () => {
  it("reads a dynamic market from announcement to end", () => {
    expect(
      read(notice({ type: "UK13", ...market("2031-02-19T23:59:59Z") })),
    ).toMatchObject({
      event: "announced",
      closesOn: "2031-02-19",
      suits: true,
    });
    expect(
      read(notice({ type: "UK14", tag: ["award", "contract"] }))?.event,
    ).toBe("new");
    expect(
      read(notice({ type: "UK15", tag: ["award", "contract"] }))?.event,
    ).toBe("changed");
    expect(
      read(notice({ type: "UK16", tag: ["contractTermination"] }))?.event,
    ).toBe("ended");
  });

  it("doesn't take a job bought through a list for a list", () => {
    expect(
      read(
        notice({
          type: "UK4",
          title: "Re-roofing via the Works DPS",
          ...market(),
        }),
      ),
    ).toBeNull();
    expect(
      read(
        notice({
          title: "Works DPS: school roof",
          tenderPeriod: { endDate: "2027-02-01T12:00:00Z" },
        }),
      ),
    ).toBeNull();
  });

  it("reads older lists, by tick box or by title", () => {
    const first = read(
      notice({
        techniques: { hasDynamicPurchasingSystem: true },
        tenderPeriod: { endDate: "2027-02-20T12:00:00Z" },
      }),
    );
    // The first deadline isn't the end of the list.
    expect(first).toMatchObject({
      event: "new",
      closesOn: null,
      firstRound: "2027-02-20",
    });
    expect(newListRow(first!).needs).toContain("20 February 2027");

    const long = read(
      notice({
        title: "Minor works DPS",
        tenderPeriod: { endDate: "2031-03-30T17:00:00Z" },
      }),
    );
    // Lists under the 2015 rules can't run past this day.
    expect(long?.closesOn).toBe("2029-02-23");
  });

  it("keeps a national list national, and Scotland to its own end date", () => {
    const at = (region: string) =>
      read(
        notice({
          title: "Minor works DPS",
          tenderPeriod: { endDate: "2031-03-30T17:00:00Z" },
          items: [{ deliveryAddresses: [{ region }] }],
        }),
      )!;
    expect(newListRow(at("UK")).area).toBe("Anywhere in the UK");
    expect(at("UKM65").closesOn).toBe("2031-03-30");
  });

  it("wants building work that names or codes roofing", () => {
    const dps = { techniques: { hasDynamicPurchasingSystem: true } };
    const suits = (fields: Record<string, unknown>) =>
      read(notice({ ...dps, ...fields }))?.suits;
    expect(suits({ description: "Plumbing only" })).toBe(false);
    expect(suits({ description: "All your energy under one roof" })).toBe(
      false,
    );
    expect(
      suits({
        mainProcurementCategory: "goods",
        description: "Roofing materials",
      }),
    ).toBe(false);
    expect(
      suits({ description: "Repairs", classification: { id: "45261900" } }),
    ).toBe(true);
    expect(
      suits({
        description: "Repairs",
        lots: [{ id: "1", title: "Pitched roofs" }],
      }),
    ).toBe(true);
  });

  it("treats an open-ended market as having no end date", () => {
    const raw = notice({ type: "UK14" });
    Object.assign(raw.tender, {
      techniques: {
        frameworkAgreement: { period: { durationInDays: "1e9999" } },
      },
    });
    expect(read(raw)?.closesOn).toBeNull();
  });
});

const list = (fields: Partial<KnownList> = {}): KnownList => ({
  name: "A list",
  checked_on: "2026-12-23",
  closes_on: "2029-02-23",
  is_open: true,
  found_automatically: false,
  notice_keys: ["ocds-h6vhtk-0aaaaa", "building works|anytown council"],
  reopen_watch: [],
  round_url: null,
  ...fields,
});

describe("what a later notice changes", () => {
  const ended = read(notice({ type: "UK16", tag: ["contractTermination"] }))!;

  it("closes a list the buyer ends", () => {
    expect(listUpdate(list(), ended)).toMatchObject({
      is_open: false,
      opens_next: "The buyer ended this list on 10 January 2027.",
    });
  });

  it("asks for a check when one of several notices behind a list ends", () => {
    const several = list({
      notice_keys: ["ocds-h6vhtk-0aaaaa", "ocds-h6vhtk-0bbbbb"],
    });
    expect(listUpdate(several, ended)).toEqual({
      page_changed_on: "2027-01-10",
    });
  });

  it("moves the end date, but leaves alone what a person read later", () => {
    const longer = read(
      notice({ type: "UK15", ...market("2030-06-30T00:00:00Z") }),
    )!;
    expect(listUpdate(list(), longer)).toEqual({ closes_on: "2030-06-30" });
    expect(listUpdate(list({ checked_on: "2027-02-01" }), longer)).toBeNull();
    // New firms joining is news about the market, not about its rules.
    expect(listUpdate(list(), read(notice({ type: "UK15" }))!)).toBeNull();
  });

  it("flags an old-style change it can't read", () => {
    const change = read(notice({ tag: ["tenderUpdate"] }), true)!;
    expect(listUpdate(list(), change)).toEqual({
      page_changed_on: "2027-01-10",
    });
    expect(read(notice({ tag: ["tenderUpdate"] }), false)).toBeNull();
  });

  it("drops the 'announced' note once a market opens", () => {
    const row = newListRow(read(notice({ type: "UK13", date: "2027-01-01" }))!);
    expect(row.needs).toContain("announced it on 1 January 2027");
    const known = list({ found_automatically: true, checked_on: "2027-01-01" });
    expect(listUpdate(known, read(notice({ type: "UK14" }))!)).toMatchObject({
      needs: null,
      checked_on: "2027-01-10",
    });
  });
});

describe("when a closed list asks for firms again", () => {
  // Like CHIC's roofing framework: a new round has a new ocid and title.
  const framework = (fields: Record<string, unknown> = {}) =>
    notice({
      type: "UK4",
      title: "Roofing Framework 2027-31",
      techniques: { hasFrameworkAgreement: true },
      tenderPeriod: { endDate: "2027-02-26T12:00:00Z" },
      ...fields,
    });
  const round = (raw: unknown) =>
    readRound(raw, normalizeOcdsRelease(raw, "find-tender"));
  const closed = list({
    is_open: false,
    closes_on: null,
    notice_keys: ["ocds-h6vhtk-0ccccc"],
    reopen_watch: ["roof|anytown"],
  });
  const reopened = {
    reopened_on: "2027-01-10",
    round_closes_on: "2027-02-26",
    round_url: "https://www.find-tender.service.gov.uk/Notice/100000-2027",
  };

  it("knows the new round by its buyer and the word roof", () => {
    expect(roundUpdate(closed, round(framework())!)).toEqual(reopened);
    const other = framework({ title: "Kitchens Framework" });
    expect(roundUpdate(closed, round(other)!)).toBeNull();
    const elsewhere = { ...closed, reopen_watch: ["roof|othertown"] };
    expect(roundUpdate(elsewhere, round(framework())!)).toBeNull();
  });

  it("knows an approved list without a framework tick, by its ocid", () => {
    const raw = framework({
      title: "Standing List of Approved Contractors",
      techniques: undefined,
    });
    const known = { ...closed, notice_keys: ["ocds-h6vhtk-0aaaaa"] };
    expect(roundUpdate(known, round(raw)!)).toEqual(reopened);
  });

  it("leaves out jobs, awards and what a person read later", () => {
    expect(round(framework({ techniques: undefined }))).toBeNull();
    expect(
      round(framework({ title: "Roofing Framework - further competition" })),
    ).toBeNull();
    expect(round(framework({ type: "UK6", tag: ["award"] }))).toBeNull();
    expect(round(framework({ tenderPeriod: undefined }))).toBeNull();
    const read = { ...closed, checked_on: "2027-02-01" };
    expect(roundUpdate(read, round(framework())!)).toBeNull();
    expect(
      roundUpdate({ ...closed, is_open: true }, round(framework())!),
    ).toBeNull();
  });

  it("takes the notice back when the buyer calls it off", () => {
    const off = round(framework({ tag: ["tenderCancellation"] }))!;
    expect(roundUpdate(closed, off)).toBeNull();
    expect(
      roundUpdate({ ...closed, round_url: reopened.round_url }, off),
    ).toEqual({ reopened_on: null, round_closes_on: null, round_url: null });
  });

  it("says so when a market we show as closed opens", () => {
    const market14 = read(
      notice({ type: "UK14", ...market("2031-01-31T00:00:00Z") }),
    )!;
    const byKey = list({ is_open: false, closes_on: null });
    expect(listUpdate(byKey, market14)).toMatchObject({
      reopened_on: "2027-01-10",
      round_closes_on: "2031-01-31",
      // Someone still has to read its rules.
      page_changed_on: "2027-01-10",
    });
    expect(
      listUpdate({ ...byKey, found_automatically: true }, market14),
    ).toMatchObject({ is_open: true, reopened_on: "2027-01-10" });
  });
});

const db = vi.hoisted(() => ({
  rows: [] as unknown[],
  writes: [] as Array<[string, unknown]>,
  fail: null as string | null,
}));
const supabase = {
  from: () => ({
    select: () => ({
      eq: () =>
        Promise.resolve({
          data: db.rows,
          error: db.fail ? { message: db.fail } : null,
        }),
    }),
    insert: (row: unknown) => {
      db.writes.push(["insert", row]);
      return Promise.resolve({ error: null });
    },
    update: (row: unknown) => ({
      eq: () => {
        db.writes.push(["update", row]);
        return Promise.resolve({ error: null });
      },
    }),
  }),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
} as any;

describe("saving what the notices say", () => {
  beforeEach(() => {
    db.rows = [];
    db.writes = [];
    db.fail = null;
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  const record = (...raws: unknown[]) =>
    recordListNotices(
      supabase,
      raws.map((raw) => ({
        raw,
        opp: normalizeOcdsRelease(raw, "find-tender"),
      })),
    );

  it("adds a list once, then updates it, whatever order they arrive in", async () => {
    await record(
      notice({ id: "2-2027", type: "UK14", date: "2027-06-02" }),
      notice({ id: "1-2027", type: "UK13", date: "2027-06-01" }),
    );
    expect(db.writes.map(([kind]) => kind)).toEqual(["insert", "update"]);
    expect(db.writes[0][1]).toMatchObject({
      name: "Building works (Anytown Council)",
      url: "https://www.find-tender.service.gov.uk/Notice/1-2027",
      area: "West Yorkshire, Yorkshire and the Humber",
      found_automatically: true,
    });
  });

  it("saves a new round of a closed list, and doesn't add it twice", async () => {
    db.rows = [
      list({ is_open: false, notice_keys: [], reopen_watch: ["roof|anytown"] }),
    ];
    await record(
      notice({
        type: "UK4",
        title: "Roofing framework",
        techniques: { hasFrameworkAgreement: true },
        tenderPeriod: { endDate: "2027-02-26T12:00:00Z" },
      }),
    );
    expect(db.writes).toEqual([
      ["update", expect.objectContaining({ round_closes_on: "2027-02-26" })],
    ]);
  });

  it("doesn't add news about a list we left out", async () => {
    await record(notice({ type: "UK15" }), notice({ type: "UK16" }));
    expect(db.writes).toEqual([]);
  });

  it("reports a failure instead of throwing", async () => {
    db.fail = "down";
    expect(await record(notice({ type: "UK14" }))).toEqual([
      "supplier lists: down",
    ]);
  });
});

const page = (fields: Partial<PageRow> = {}): PageRow => ({
  name: "A list",
  url: "https://www.anytown.gov.uk/approved-list",
  source_url: null,
  page_hash: "old",
  page_next_hash: null,
  page_checked_at: "2027-01-01T00:00:00Z",
  ...fields,
});

const row0 = page().url;

describe("looking at buyers' pages", () => {
  const now = new Date("2027-01-10T00:00:00Z");

  it("reads the buyer's page, not a site many buyers share", () => {
    const fts = "https://www.find-tender.service.gov.uk/Notice/1-2027";
    expect(pageToCheck(page({ source_url: fts }))).toBe(page().url);
    expect(
      pageToCheck(
        page({ source_url: fts, url: "https://in-tendhost.co.uk/x" }),
      ),
    ).toBeNull();
  });

  it("looks weekly, and the next day when a change needs confirming", () => {
    expect(isDue(page(), now)).toBe(true);
    expect(isDue(page({ page_checked_at: "2027-01-08T12:00:00Z" }), now)).toBe(
      false,
    );
    expect(
      isDue(
        page({
          page_checked_at: "2027-01-08T12:00:00Z",
          page_next_hash: "new",
        }),
        now,
      ),
    ).toBe(true);
  });

  it("counts a change only when it is seen twice", () => {
    const first = pageResult(page(), "new", now);
    expect(first.page_next_hash).toBe("new");
    expect(first.page_changed_on).toBeUndefined();
    expect(
      pageResult(page({ page_next_hash: "new" }), "new", now),
    ).toMatchObject({
      page_hash: "new",
      page_changed_on: "2027-01-10",
    });
    // A page that differs every time is never called changed.
    expect(
      pageResult(page({ page_next_hash: "new" }), "newer", now).page_changed_on,
    ).toBeUndefined();
  });

  it("doesn't claim to have read a page that refused", () => {
    expect(pageResult(page(), null, now)).toEqual({
      page_checked_at: now.toISOString(),
    });
  });

  it("ignores menus and news", () => {
    const html = (menu: string, rule: string) =>
      `<nav><li>Apply for ${menu} here</li></nav><p>${rule}</p><p>Weather today is rainy and cold.</p>`;
    const rule = "Contractors can apply until March 2029.";
    expect(meaningfulText(html("parking", rule))).toBe(rule.toLowerCase());
    expect(meaningfulText(html("bins", rule))).toBe(
      meaningfulText(html("parking", rule)),
    );
  });

  it("follows robots.txt", () => {
    const robots =
      "User-agent: BadBot\nDisallow: /\n\nUser-agent: *\nDisallow: /search\nAllow: /search/help";
    expect(robotsAllow(robots, "/approved-list")).toBe(true);
    expect(robotsAllow(robots, "/search?q=x")).toBe(false);
    expect(robotsAllow(robots, "/search/help")).toBe(true);
    expect(robotsAllow("User-agent: *\nDisallow: /", "/x")).toBe(false);
    expect(robotsAllow("User-agent: *\nDisallow:", "/x")).toBe(true);
  });

  describe("one look", () => {
    const site = "https://www.anytown.gov.uk";
    const html = (text: string, status = 200) =>
      new Response(`<p>${text}</p>`, {
        status,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    const look = async (row = page({ page_hash: null })) => {
      const saved: Record<string, unknown>[] = [];
      const client = {
        from: () => ({
          select: () => ({
            eq: () => ({
              order: () => Promise.resolve({ data: [row], error: null }),
            }),
          }),
          update: (values: Record<string, unknown>) => {
            saved.push(values);
            return { eq: () => Promise.resolve({ error: null }) };
          },
        }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any;
      expect(await checkListPages(client, now)).toBe(1);
      return saved[0];
    };

    it("remembers a page, and notices when it goes", async () => {
      web.pages = { [row0]: html("Roofers can apply until March 2029.") };
      expect(await look()).toMatchObject({
        page_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
        page_read_on: "2027-01-10",
      });
      web.pages = {};
      expect((await look(page())).page_next_hash).toBe("gone");
    });

    it("keeps out when the site says so or refuses", async () => {
      const nothing = { page_checked_at: now.toISOString() };
      web.pages = {
        [row0]: html("Roofers can apply until March 2029."),
        [`${site}/robots.txt`]: new Response("User-agent: *\nDisallow: /"),
      };
      expect(await look()).toEqual(nothing);
      web.pages = { [row0]: html("Roofers are refused here today.", 403) };
      expect(await look()).toEqual(nothing);
    });

    it("asks the official API about a Contracts Finder notice", async () => {
      const id = "0a926d8c-9776-4beb-a748-e7e9d3394eea";
      web.pages = {
        [`https://www.contractsfinder.service.gov.uk/api/rest/2/get_published_notice/json/${id}`]:
          Response.json({
            notice: { status: "Open", deadlineDate: "2029-04-02" },
          }),
      };
      const saved = await look(
        page({
          page_hash: null,
          source_url: `https://www.contractsfinder.service.gov.uk/Notice/${id}`,
        }),
      );
      expect(saved.page_read_on).toBe("2027-01-10");
    });
  });
});
