import { describe, expect, it } from "vitest";
import { recentWins, winsIn, type WinRow } from "@/lib/builders";
import { comingUp, type NoticeRow } from "@/lib/coming-up";
import { endingOnRegisters } from "@/lib/contract-registers";
import { wayIn } from "@/lib/how-to-get-invited";
import { writeIntroduction } from "@/lib/introduction";
import { EMPTY_PACK } from "@/lib/supplier-pack/types";

const NOW = new Date("2026-12-27T12:00:00Z");

const win = (over: Partial<WinRow>): WinRow => ({
  id: "1",
  title: "Primary School extension",
  buyer_name: "Essex County Council",
  buyer_region: null,
  region: "UKH3",
  source_name: "find-tender",
  source_notice_id: "112000-2026",
  source_url: null,
  cpv_codes: ["45214210"],
  lot_titles: null,
  value_amount: 1_200_000,
  winners: ["A Builder Ltd"],
  how_bought: null,
  published_at: "2026-12-01T00:00:00Z",
  contract_start_at: null,
  contract_end_at: null,
  description: "Two new classrooms with a flat roof.",
  ...over,
});
const count = (...rows: WinRow[]) => recentWins(rows, NOW).length;

describe("builders who just won work", () => {
  it("lists a builder who may need a roofer, and writes to them", () => {
    const [found] = recentWins([win({})], NOW);
    expect(found).toMatchObject({ builder: "A Builder Ltd", namesRoof: true });
    expect(winsIn([found], ["East of England"])).toHaveLength(1);
    expect(winsIn([found], ["London"])).toHaveLength(0);
    const { body } = writeIntroduction(found, null, EMPTY_PACK, NOW);
    expect(body).toContain(
      "you won “Primary School extension” for Essex County Council",
    );
    expect(body).toContain("whether you still need a roofer");
  });

  it("leaves out jobs with no roof for them to price", () => {
    expect(count(win({ title: "School road resurfacing" }))).toBe(0);
    expect(count(win({ title: "Kitchen refurbishment" }))).toBe(0);
    expect(count(win({ title: "School roof replacement" }))).toBe(0);
    expect(count(win({ cpv_codes: ["71000000"] }))).toBe(0);
  });

  it("leaves out old, small, huge and shared wins", () => {
    expect(count(win({ published_at: "2026-08-01T00:00:00Z" }))).toBe(0);
    expect(count(win({ value_amount: 90_000 }))).toBe(0);
    expect(count(win({ value_amount: 400_000_000 }))).toBe(0);
    expect(count(win({ winners: ["A Ltd", "B Ltd"] }))).toBe(0);
    expect(count(win({ winners: ["Refer to notice"] }))).toBe(0);
  });

  it("shows a win once, from its newest notice", () => {
    const rows = [
      win({}),
      win({ id: "2", published_at: "2026-12-10T00:00:00Z" }),
    ];
    expect(recentWins(rows, NOW).map((w) => w.id)).toEqual(["2"]);
  });
});

describe("wider programmes coming up", () => {
  const plan = (over: Partial<NoticeRow>): NoticeRow => ({
    ...win({ value_amount: null, winners: null }),
    title: "Housing Repairs and Associated Works Programme",
    procurement_stage: "planning",
    expected_at: "2027-01-14T00:00:00Z",
    cpv_codes: ["45000000"],
    description: "Windows and doors, refurbishment, roofing and scaffolding.",
    ...over,
  });

  it("says when roofing is only part of a programme", () => {
    expect(comingUp([plan({})], NOW)).toMatchObject([{ wider: true }]);
    const [roof] = comingUp([plan({ title: "Library roof" })], NOW);
    expect(roof.wider).toBeUndefined();
  });

  it("ignores roofs that aren't work on a roof", () => {
    const roofs = "Flat roofs: reinforced concrete.";
    expect(comingUp([plan({ description: roofs })], NOW)).toEqual([]);
    expect(comingUp([plan({ cpv_codes: ["45111100"] })], NOW)).toEqual([]);
  });
});

describe("contracts on councils' registers", () => {
  it("shows them until they end", () => {
    expect(endingOnRegisters(NOW)).toMatchObject([
      {
        buyer: "Islington Council",
        ends: "2027-03-16",
        lastEnds: "2027-07-13",
      },
    ]);
    const [last] = endingOnRegisters(new Date("2027-07-01T00:00:00Z"));
    expect(last.heldBy).toHaveLength(1);
    expect(last.lastEnds).toBeUndefined();
    expect(endingOnRegisters(new Date("2027-08-01T00:00:00Z"))).toEqual([]);
  });
});

describe("how to get asked", () => {
  it("knows London buyers however they are written", () => {
    expect(wayIn("Wandsworth Borough Council")?.text).toContain(
      "Constructionline",
    );
    expect(wayIn("LONDON BOROUGH OF SOUTHWARK")?.text).toContain(
      "SafeContractor",
    );
    expect(wayIn("London Borough of Islington")?.url).toContain(
      "londontenders",
    );
    expect(wayIn("The London Borough of Enfield")?.text).toContain("local");
  });

  it("says nothing about buyers it doesn't know", () => {
    expect(wayIn("Leeds City Council")).toBeNull();
    expect(wayIn("Sutton Coldfield Town Council")).toBeNull();
    expect(wayIn("Richmondshire District Council")).toBeNull();
  });
});
