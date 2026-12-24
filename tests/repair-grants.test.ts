import { afterEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { writeIntroduction } from "@/lib/introduction";
import { regionOfCouncil } from "@/lib/repair-grants/councils";
import {
  fundedIn,
  stillFresh,
  type FundedBuilding,
} from "@/lib/repair-grants/funded";
import {
  heritageFund,
  roofWork,
  shortName,
} from "@/lib/repair-grants/heritage-fund";
import { schoolCondition } from "@/lib/repair-grants/school-condition";
import { syncRepairGrants } from "@/lib/repair-grants/sync";
import { EMPTY_PACK } from "@/lib/supplier-pack/types";

const NOW = new Date("2026-12-24T12:00:00Z");

const HEADER =
  "\uFEFFProject Reference,Title,Description,Amount Awarded,Award Date,Recipient Org:Name,Beneficiary Location:Name,Beneficiary Location:Geographic Code";
const csv = (...rows: string[]) => Buffer.from([HEADER, ...rows].join("\n"));
const COWLEY =
  'NM-1,"""St Mary’s Church Cowley, Roof Repair""","""A medieval church. We will replace the roof of the nave.""",170919,2026-03-11,Cowley: St Mary,Gloucestershire,E10000013';

const sheet = (rows: unknown[][]) => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Approved");
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
};

const grant = (over: Partial<FundedBuilding>): FundedBuilding => ({
  id: "heritage-fund:NM-1",
  list_name: "heritage-fund",
  building: "church",
  recipient: "St Mary, Cowley",
  project: "St Mary’s Church Cowley, Roof Repair",
  roof_work: null,
  council: "Gloucestershire",
  region: "South West England",
  amount: 170919,
  awarded_on: "2026-03-11",
  ...over,
});

describe("the Heritage Fund's list", () => {
  it("keeps recent roof repairs and says what they are", () => {
    const grants = heritageFund.read(
      csv(
        COWLEY,
        "NM-2,A new roof,Replace the roof.,1000,2019-01-01,Old Hall,Kent,E10000016",
        "NM-3,Stories under one roof,We restore old films under one roof.,1000,2026-03-11,A Museum,Kent,E10000016",
        "NM-5,Under One Roof,We repair the porch. The roof space will open to visitors.,1000,2026-03-11,A Church,Kent,E10000016",
        "NM-4,Roof garden talks,Talks about the roof garden.,1000,2026-03-11,A Club,Kent,E10000016",
      ),
      { url: "" },
      NOW,
    );
    expect(grants).toEqual([
      grant({ roof_work: "We will replace the roof of the nave." }),
    ]);
  });

  it("says so when the columns change", () => {
    expect(() =>
      heritageFund.read(Buffer.from("Ref,Name\n1,A"), { url: "" }, NOW),
    ).toThrow(/Columns not found/);
  });

  it("shortens parish names", () => {
    expect(
      shortName(
        "The Parochial Church Council Of The Ecclesiastical Parish Of Paignton",
      ),
    ).toBe("Paignton Parochial Church Council");
    expect(shortName("St Levan: St Levan")).toBe("St Levan");
  });

  it("cuts a long sentence without losing the roof", () => {
    const text = `${"We care for the hall ".repeat(20)}and will repair the roof soon.`;
    const cut = roofWork(text)!;
    expect(cut).toContain("repair the roof");
    expect(cut.length).toBeLessThan(230);
    expect(roofWork("Friends of St. Mary will repair the roof.")).toBe(
      "Friends of St. Mary will repair the roof.",
    );
  });
});

describe("the school list", () => {
  it("reads both layouts and keeps roof jobs", () => {
    const winners = sheet([
      ["Project Ref", "LA", "URN", "School Name", "Project Name"],
      ["CIF-1", "Bury", 1, "Derby High", "Fire doors"],
      ["CIF-2", "Sheffield", 2, "Hunter's Bar", "PITCHED ROOF REPLACEMENT"],
    ]);
    const appeals = sheet([
      [
        "Project reference",
        "Project name",
        "School name",
        "Local authority name",
      ],
      ["CIF-3", "Refurbishment of roofs", "Lindley Infant", "Kirklees"],
    ]);
    const about = { url: "", announced: "2026-05-22" };
    const read = [winners, appeals].flatMap((f) =>
      schoolCondition.read(f, about, NOW),
    );
    expect(read.map((g) => [g.recipient, g.project, g.region])).toEqual([
      ["Hunter's Bar", "Pitched roof replacement", "Yorkshire and the Humber"],
      ["Lindley Infant", "Refurbishment of roofs", "Yorkshire and the Humber"],
    ]);
  });
});

describe("which ones a roofer sees", () => {
  it("drops old ones, schools sooner than churches", () => {
    const list = [
      grant({ id: "old", awarded_on: "2025-11-01" }),
      grant({ id: "church", awarded_on: "2026-01-14" }),
      grant({
        id: "school",
        list_name: "school-condition",
        awarded_on: "2026-05-22",
      }),
      grant({ id: "new", awarded_on: "2026-09-10" }),
    ];
    expect(stillFresh(list, NOW).map((g) => g.id)).toEqual(["new", "church"]);
  });

  it("matches the firm's areas", () => {
    const list = [grant({}), grant({ id: "w", region: "Wales" })];
    expect(fundedIn(list, ["Wales"]).map((g) => g.id)).toEqual(["w"]);
    expect(fundedIn(list, ["England"])).toHaveLength(1);
    expect(fundedIn(list, [])).toHaveLength(2);
  });

  it("knows councils however they are written", () => {
    expect(regionOfCouncil("Bristol, City of")).toBe("South West England");
    expect(regionOfCouncil("City of London")).toBe("London");
    expect(regionOfCouncil("Highland", "S12000017")).toBe("Scotland");
    expect(regionOfCouncil("Atlantis")).toBeNull();
  });

  it("writes a letter about the grant", () => {
    const { body } = writeIntroduction(grant({}), null, EMPTY_PACK, NOW);
    expect(body).toContain(
      "St Mary, Cowley was given £170,919 by The National Lottery Heritage Fund in March 2026",
    );
    expect(body).toContain("whether you have chosen a roofer yet");
  });
});

describe("keeping the lists current", () => {
  afterEach(() => vi.unstubAllGlobals());

  function fakeDatabase(lists: Array<Record<string, unknown>>) {
    const saved: Record<string, unknown[]> = {
      repair_grants: [],
      repair_grant_lists: [],
    };
    const removed = vi.fn();
    const from = (table: string) => ({
      select: async () => ({ data: lists, error: null }),
      upsert: async (rows: unknown) => {
        saved[table].push(...[rows].flat());
        return { error: null };
      },
      delete: () => ({
        eq: () => ({
          lt: async () => {
            removed();
            return { error: null };
          },
        }),
      }),
    });
    return { db: { from } as never, saved, removed };
  }
  const recent = {
    name: "school-condition",
    tried_at: NOW.toISOString(),
    failures: 0,
  };
  const answer = (file: Buffer) =>
    vi.fn(async (url: string) =>
      url.endsWith(".csv")
        ? new Response(new Uint8Array(file))
        : new Response(
            '<a href="/f/nlhf_360data_01042004-31032013.csv"></a><a href="/f/nlhf_360data_01042013-30092026.csv"></a>',
          ),
    );

  it("reads the newest file once", async () => {
    const fetch = answer(csv(COWLEY));
    vi.stubGlobal("fetch", fetch);
    const first = fakeDatabase([recent]);
    expect(await syncRepairGrants(first.db, NOW)).toBe(1);
    expect(fetch.mock.calls.at(-1)![0]).toContain("30092026.csv");
    expect(first.saved.repair_grants).toHaveLength(1);
    expect(first.removed).toHaveBeenCalledOnce();

    const row = first.saved.repair_grant_lists[0] as Record<string, unknown>;
    expect(row).toMatchObject({ failures: 0, last_error: null });
    const week = new Date(NOW.getTime() + 7 * 86_400_000);
    const again = fakeDatabase([
      { ...recent, tried_at: week.toISOString() },
      row,
    ]);
    fetch.mockClear();
    expect(await syncRepairGrants(again.db, week)).toBe(1);
    expect(fetch).toHaveBeenCalledOnce();
    expect(again.removed).not.toHaveBeenCalled();
  });

  it("keeps what it has when a file can't be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", answer(Buffer.from("Ref,Name\n1,A")));
    const { db, saved, removed } = fakeDatabase([recent]);
    await syncRepairGrants(db, NOW);
    expect(removed).not.toHaveBeenCalled();
    expect(saved.repair_grant_lists[0]).toMatchObject({ failures: 1 });
    expect(saved.repair_grant_lists[0]).not.toHaveProperty("checked_at");
  });
});
