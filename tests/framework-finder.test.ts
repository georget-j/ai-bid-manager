/**
 * The framework finder: it never says a firm has something it doesn't, never
 * hides that rules are unknown, and only shows a framework that can be joined.
 */

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { Portal } from "@/lib/portals";
import type {
  OpportunityRow,
  OrganisationProfileRow,
} from "@/lib/procurement/types";
import { listOpportunities } from "@/lib/procurement/data";
import { listFrameworks, pickFrameworks } from "@/lib/supplier-pack/frameworks";
import {
  coversPlaces,
  isKnownAsk,
  isOpen,
  matchList,
  sortMatches,
} from "@/lib/supplier-pack/match";
import { EMPTY_PACK } from "@/lib/supplier-pack/types";

vi.mock("@/lib/procurement/data", () => ({ listOpportunities: vi.fn() }));

const NOW = new Date("2026-12-23T10:00:00Z");

const list = (fields: Partial<Portal>) =>
  ({
    name: "A list",
    asks: [],
    places: "UK",
    closes_on: null,
    is_open: true,
    ...fields,
  }) as Portal;

const firm = (profile: Partial<OrganisationProfileRow>, pack = EMPTY_PACK) => ({
  profile: profile as OrganisationProfileRow,
  pack,
});

const status = (ask: string, ...accreditations: string[]) =>
  matchList(list({ asks: [ask] }), firm({ accreditations }), NOW).asks[0]
    .status;

describe("what a list asks for", () => {
  it("uses only rules we know, in every migration", () => {
    const dir = "supabase/migrations";
    const codes = readdirSync(dir)
      .filter((f) => f >= "20261223190000")
      .flatMap((f) => [
        ...readFileSync(`${dir}/${f}`, "utf8").matchAll(
          /'\{([a-z0-9:,-]+)\}'/g,
        ),
      ])
      .flatMap((m) => m[1].split(","));
    expect(codes.length).toBeGreaterThan(5);
    expect(codes.filter((c) => !isKnownAsk(c))).toEqual([]);
  });

  it("reads certificates however a firm writes them", () => {
    expect(status("iso9001", "ISO 9001:2015")).toBe("have");
    expect(status("iso9001", "ISO9001")).toBe("have");
    expect(status("iso14001", "ISO 9001")).toBe("missing");
    expect(status("ssip", "Safe Contractor")).toBe("have");
    expect(status("ssip", "NFRC")).toBe("missing");
  });

  it("doesn't guess a Constructionline level", () => {
    const gold = "constructionline-gold";
    expect(status(gold, "Constructionline Gold")).toBe("have");
    expect(status(gold, "Constructionline Silver")).toBe("missing");
    expect(status(gold, "Constructionline")).toBe("check");
    expect(status("constructionline-silver", "Constructionline Gold")).toBe(
      "have",
    );
    // Bronze and up include a safety certificate.
    expect(status("ssip", "Constructionline Bronze")).toBe("have");
    expect(status("ssip", "Constructionline")).toBe("check");
  });

  it("checks how much cover, and that it hasn't run out", () => {
    const cover = (amount: number, expires_at?: string) =>
      matchList(
        list({ asks: ["public-liability:5000000"] }),
        firm({ insurance: { public_liability: { amount, expires_at } } }),
        NOW,
      ).fit;
    expect(cover(5_000_000, "2027-08-31")).toBe("ready");
    expect(cover(2_000_000, "2027-08-31")).toBe("gaps");
    expect(cover(5_000_000, "2026-11-30")).toBe("gaps");
  });

  it("checks turnover, and asks when we don't have it", () => {
    const turnover = (annual_turnover: number | null) =>
      matchList(
        list({ asks: ["turnover:1000000"] }),
        firm({ annual_turnover }),
        NOW,
      ).asks[0].status;
    expect(turnover(1_200_000)).toBe("have");
    expect(turnover(400_000)).toBe("missing");
    expect(turnover(null)).toBe("check");
  });

  it("never calls a firm ready when the rules are unknown", () => {
    expect(matchList(list({}), firm({}), NOW).fit).toBe("unknown");
    expect(
      matchList(
        list({ asks: ["ssip", "something-new"] }),
        firm({ accreditations: ["CHAS"] }),
        NOW,
      ).fit,
    ).toBe("unknown");
  });

  it("puts the best match first", () => {
    const match = (name: string, asks: string[]) =>
      matchList(list({ name, asks }), firm({ accreditations: ["CHAS"] }), NOW);
    expect(
      sortMatches([
        match("unknown", []),
        match("two gaps", ["iso9001", "iso14001"]),
        match("one gap", ["ssip", "iso9001"]),
        match("ready", ["ssip"]),
      ]).map((m) => m.list.name),
    ).toEqual(["ready", "one gap", "two gaps", "unknown"]);
  });
});

describe("which lists show", () => {
  it("closes a list after its last day", () => {
    expect(isOpen(list({ closes_on: "2026-12-23" }), NOW)).toBe(true);
    expect(isOpen(list({ closes_on: "2026-12-22" }), NOW)).toBe(false);
    expect(isOpen(list({ is_open: false }), NOW)).toBe(false);
  });

  it("leaves out only lists that are somewhere else", () => {
    const covers = (region: string | null, ...wanted: string[]) =>
      coversPlaces({ region }, wanted);
    expect(covers("UKL24", "Wales")).toBe(true);
    expect(covers("UKL24", "London")).toBe(false);
    expect(covers("UKC, UKD, UKL", "England")).toBe(true);
    expect(covers("UK", "Scotland")).toBe(true);
    expect(covers(null, "Scotland")).toBe(true);
    expect(covers("UKL24")).toBe(true);
  });
});

describe("frameworks with a deadline", () => {
  const tender = (fields: Partial<OpportunityRow>) =>
    ({
      id: "1",
      title: "Roofing framework",
      buyer_name: "A Council",
      status: "active",
      framework_flag: false,
      region: "UKL",
      source_name: "find-tender",
      published_at: "2026-12-01T00:00:00Z",
      deadline_at: "2027-01-22T12:00:00Z",
      ...fields,
    }) as OpportunityRow;
  const picked = (...rows: Partial<OpportunityRow>[]) =>
    pickFrameworks(rows.map(tender), NOW).length;

  it("needs to be a framework that is still open or announced", () => {
    expect(picked({})).toBe(1);
    expect(picked({ title: "Library roof" })).toBe(0);
    expect(picked({ title: "Repairs", framework_flag: true })).toBe(1);
    expect(picked({ deadline_at: "2026-12-22T12:00:00Z" })).toBe(0);
    expect(picked({ deadline_at: null })).toBe(0);
    expect(picked({ deadline_at: null, status: "planned" })).toBe(1);
    expect(
      picked({ status: "planned", published_at: "2025-06-01T00:00:00Z" }),
    ).toBe(0);
  });

  it("looks in descriptions too, and lists the soonest first", async () => {
    vi.mocked(listOpportunities).mockImplementation(async (opts) => {
      const rows =
        opts.status !== "active"
          ? []
          : opts.frameworkAbout
            ? [
                tender({
                  id: "2",
                  title: "Property repairs",
                  framework_flag: true,
                  deadline_at: "2027-01-08T12:00:00Z",
                }),
                tender({ id: "1" }),
              ]
            : [tender({ id: "1" })];
      return { opportunities: rows, total: rows.length };
    });
    vi.useFakeTimers({ now: NOW });
    const found = await listFrameworks();
    vi.useRealTimers();
    expect(found?.map((f) => f.id)).toEqual(["2", "1"]);
  });

  it("shows one that was published twice only once", () => {
    expect(picked({ id: "1" }, { id: "2" })).toBe(1);
  });
});
