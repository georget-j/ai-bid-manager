import { beforeEach, describe, expect, it, vi } from "vitest";
import { noticeUrl } from "@/lib/buyers-near";
import { comingUp, comingUpIn, type NoticeRow } from "@/lib/coming-up";
import { writeIntroduction } from "@/lib/introduction";
import { normalizeOcdsRelease } from "@/lib/procurement/normalizers/ocds";
import { EMPTY_PACK } from "@/lib/supplier-pack/types";

const NOW = new Date("2026-12-24T12:00:00Z");

const row = (over: Partial<NoticeRow>): NoticeRow => ({
  id: "1",
  title: "Major works and roofing repairs",
  buyer_name: "Reading Borough Council",
  buyer_region: null,
  region: "UKJ11",
  source_name: "find-tender",
  source_notice_id: "107532-2026",
  source_url: null,
  cpv_codes: [],
  lot_titles: null,
  value_amount: null,
  winners: null,
  how_bought: null,
  published_at: "2026-11-12T00:00:00Z",
  contract_start_at: null,
  contract_end_at: null,
  procurement_stage: "planning",
  expected_at: null,
  ...over,
});
const contract = (over: Partial<NoticeRow>) =>
  row({
    procurement_stage: "award",
    title: "Responsive roofing works",
    contract_start_at: "2024-03-31",
    contract_end_at: "2027-03-31",
    winners: ["A Roofer"],
    ...over,
  });

describe("jobs coming up", () => {
  it("lists announced jobs and contracts about to end, soonest first", () => {
    const jobs = comingUp(
      [
        row({ id: "undated", title: "Library roof" }),
        contract({ id: "ending" }),
        row({ id: "dated", expected_at: "2027-01-07" }),
      ],
      NOW,
    );
    expect(jobs.map((j) => [j.id, j.kind])).toEqual([
      ["dated", "announced"],
      ["ending", "ending"],
      ["undated", "announced"],
    ]);
    expect(jobs[1]).toMatchObject({ ends: "2027-03-31", heldBy: ["A Roofer"] });
  });

  it("drops a job once it has opened, been awarded, or gone quiet", () => {
    const count = (...rows: NoticeRow[]) => comingUp(rows, NOW).length;
    const later = { published_at: "2026-12-01T00:00:00Z" };
    expect(count(row({}), row({ procurement_stage: "tender", ...later }))).toBe(
      0,
    );
    expect(count(row({}), row({ procurement_stage: "award", ...later }))).toBe(
      0,
    );
    expect(count(row({ contract_start_at: "2026-09-01" }))).toBe(0);
    expect(count(row({ published_at: "2026-05-01T00:00:00Z" }))).toBe(0);
    expect(
      count(
        row({
          published_at: "2026-05-01T00:00:00Z",
          contract_start_at: "2027-04-19",
        }),
      ),
    ).toBe(1);
  });

  it("leaves out single roofs, far-off endings and advice", () => {
    const count = (over: Partial<NoticeRow>) =>
      comingUp([contract(over)], NOW).length;
    expect(
      count({ title: "School roof renewal", contract_start_at: "2026-02-01" }),
    ).toBe(0);
    expect(count({ contract_end_at: "2028-06-30" })).toBe(0);
    expect(count({ contract_end_at: "2026-11-30" })).toBe(0);
    expect(count({ title: "Roofing consultancy framework" })).toBe(0);
  });

  it("shows only the area picked", () => {
    const jobs = comingUp(
      [
        row({ id: "a" }),
        row({ id: "b", title: "Leeds roofs", region: "UKE42" }),
      ],
      NOW,
    );
    expect(comingUpIn(jobs, []).length).toBe(2);
    expect(comingUpIn(jobs, ["South East England"]).map((j) => j.id)).toEqual([
      "a",
    ]);
  });

  it("writes a letter that fits the job", () => {
    const [soon] = comingUp([row({ expected_at: "2027-01-07" })], NOW);
    const early = writeIntroduction(soon, null, EMPTY_PACK, NOW).body;
    expect(early).toContain(
      "your early notice for “Major works and roofing repairs”",
    );
    expect(early).toContain("when you expect to ask for prices");
    const [old] = comingUp([contract({})], NOW);
    expect(writeIntroduction(old, null, EMPTY_PACK, NOW).body).toContain(
      "your contract for “Responsive roofing works” ends in March 2027",
    );
  });
});

describe("early notices", () => {
  it("keeps when it opens and when the work starts", () => {
    // The shape of Find a Tender notice 107532-2026.
    const release = {
      id: "107532-2026",
      tag: ["planning"],
      tender: {
        title: "Major Works and Roofing Repairs",
        status: "planned",
        communication: { futureNoticeDate: "2027-01-07T23:59:59Z" },
        lots: [
          {
            contractPeriod: {
              startDate: "2027-04-01T00:00:00+01:00",
              endDate: "2030-03-31T23:59:59+01:00",
            },
          },
        ],
      },
    };
    expect(normalizeOcdsRelease(release, "find-tender")).toMatchObject({
      expectedAt: "2027-01-07T23:59:59Z",
      contractStartAt: "2027-04-01T00:00:00+01:00",
      contractEndAt: "2030-03-31T23:59:59+01:00",
    });
  });

  it("links to the official notice", () => {
    const url = (source_name: string, source_notice_id: string) =>
      noticeUrl({ source_name, source_notice_id, source_url: null });
    expect(url("find-tender", "107532-2026")).toBe(
      "https://www.find-tender.service.gov.uk/Notice/107532-2026",
    );
    expect(url("public-contracts-scotland", "NOV569842")).toContain(
      "ID=NOV569842",
    );
    expect(
      url("contracts-finder", "29d5139a-686f-4f06-b986-a85bc5364ac7-922934"),
    ).toBe(
      "https://www.contractsfinder.service.gov.uk/Notice/29d5139a-686f-4f06-b986-a85bc5364ac7",
    );
    expect(url("find-tender", "something else")).toBeNull();
  });
});

const db = vi.hoisted(() => ({
  rows: [] as Array<{
    id: string;
    source_notice_id: string;
    local_only?: null;
  }>,
  updates: [] as Array<Record<string, unknown>>,
  failedSearches: 0,
}));
vi.mock("@/lib/supabase-service", () => ({
  getServiceSupabase: () => ({
    from: () => {
      const query: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in", "is", "or", "order"]) {
        query[m] = () => query;
      }
      query.limit = async () =>
        db.failedSearches-- > 0
          ? { data: null, error: { message: "statement timeout" } }
          : { data: db.rows, error: null };
      query.update = (values: Record<string, unknown>) => ({
        eq: async () => {
          db.updates.push(values);
          return { error: null };
        },
      });
      return query;
    },
  }),
}));

describe("filling in older notices", () => {
  beforeEach(() => {
    db.updates = [];
    db.failedSearches = 0;
    vi.useRealTimers();
  });
  const answer = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status });

  it("adds what was missed, and skips a notice that no longer exists", async () => {
    const { fillInDetails } = await import("@/lib/procurement/fill-in");
    db.rows = [
      { id: "a", source_notice_id: "1-2026" },
      { id: "b", source_notice_id: "2-2026" },
      { id: "c", source_notice_id: "3-2026", local_only: null },
    ];
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          answer(200, {
            releases: [
              {
                id: "1-2026",
                tag: ["award"],
                awards: [{ suppliers: [{ name: "A Roofer" }] }],
              },
            ],
          }),
        )
        .mockResolvedValueOnce(answer(404, {}))
        .mockResolvedValueOnce(
          answer(200, { releases: [{ id: "3-2026", tag: ["tender"] }] }),
        ),
    );
    expect(await fillInDetails(10_000)).toBe(3);
    expect(db.updates[0]).toMatchObject({ winners: ["A Roofer"] });
    // No price on the notice, so the stored one is left alone.
    expect(db.updates[0]).not.toHaveProperty("value_amount");
    expect(Object.keys(db.updates[1])).toEqual(["details_read_at"]);
    // Looked, and anyone can bid, so it isn't asked for again.
    expect(db.updates[2]).toMatchObject({ local_only: "" });
  });

  it("stops when the site isn't answering, and tries again next time", async () => {
    const { fillInDetails } = await import("@/lib/procurement/fill-in");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(answer(500, {})));
    expect(await fillInDetails(10_000)).toBe(0);
    expect(db.updates).toEqual([]);
  });

  it("still reads what the other searches find when one fails", async () => {
    const { fillInDetails } = await import("@/lib/procurement/fill-in");
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.failedSearches = 1;
    db.rows = [{ id: "a", source_notice_id: "1-2026", local_only: null }];
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          answer(200, { releases: [{ id: "1-2026", tag: ["tender"] }] }),
        ),
    );
    expect(await fillInDetails(10_000)).toBe(1);
  });
});
