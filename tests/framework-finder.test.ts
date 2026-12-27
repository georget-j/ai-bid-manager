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
  isReopened,
  matchList,
  reopenedFor,
  sortMatches,
} from "@/lib/supplier-pack/match";
import { nextCertificates } from "@/lib/supplier-pack/next-certificate";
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
    reopened_on: null,
    round_closes_on: null,
    round_url: null,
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
    expect(status("ssip", "Safe-T-Cert")).toBe("have");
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

describe("a list that opened again", () => {
  const back = (fields: Partial<Portal> = {}) =>
    list({
      name: "Back",
      url: "https://a.example/back",
      is_open: false,
      reopened_on: "2026-12-10",
      round_closes_on: "2027-01-15",
      ...fields,
    });

  it("is open until the round's last day, then closed again", () => {
    expect(isOpen(back(), NOW)).toBe(true);
    expect(isOpen(back(), new Date("2027-01-16T00:00:00Z"))).toBe(false);
  });

  it("stops being news after a while when it stays open for good", () => {
    const stays = (reopened_on: string) =>
      back({ is_open: true, round_closes_on: null, reopened_on });
    expect(isReopened(stays("2026-12-10"), NOW)).toBe(true);
    expect(isReopened(stays("2026-09-10"), NOW)).toBe(false);
    expect(isOpen(stays("2026-09-10"), NOW)).toBe(true);
  });

  it("comes first", () => {
    const m = [list({ name: "Ready", asks: ["ssip"] }), back()].map((l) =>
      matchList(l, firm({ accreditations: ["CHAS"] }), NOW),
    );
    expect(sortMatches(m, NOW)[0].list.name).toBe("Back");
  });

  it("is shown to firms that work there and haven't applied", () => {
    const shown = (
      regions: string[],
      progress: Record<string, "applied" | "joined"> = {},
    ) =>
      reopenedFor([back({ places: "UKL" })], { regions, progress }, NOW).length;
    expect(shown(["Wales"])).toBe(1);
    expect(shown([])).toBe(1);
    expect(shown(["London"])).toBe(0);
    expect(shown(["Wales"], { "https://a.example/back": "applied" })).toBe(0);
  });
});

describe("which certificate to get next", () => {
  const lists = [
    list({ name: "A", asks: ["ssip"] }),
    list({ name: "B", asks: ["ssip", "public-liability:5000000"] }),
    list({ name: "C", asks: ["ssip", "constructionline-silver"] }),
    list({ name: "D", asks: ["iso9001", "iso14001"] }),
    list({ name: "E", asks: ["past-jobs"] }),
    list({ name: "F" }),
  ];
  const advice = (ls: Portal[], ...accreditations: string[]) =>
    nextCertificates(ls, {
      accreditations,
    } as unknown as OrganisationProfileRow);
  const names = (ls: Portal[], ...held: string[]) =>
    advice(ls, ...held).next.map((c) => c.name);

  it("starts with the one that helps on most lists", () => {
    const { next, known } = advice(lists);
    expect(next[0]).toMatchObject({
      name: "a safety certificate such as CHAS",
      opens: ["A", "B"],
    });
    expect(known).toBe(5);
    // Two certificates that open the same lists are one choice.
    expect(names(lists)).toEqual([
      "a safety certificate such as CHAS",
      "ISO 9001 and ISO 14001",
    ]);
  });

  it("moves on once the firm has it", () => {
    expect(names(lists, "CHAS")).toEqual([
      "Constructionline Silver",
      "ISO 9001 and ISO 14001",
    ]);
    expect(names(lists, "CHAS", "ISO 9001:2015")).toEqual([
      "Constructionline Silver",
      "ISO 14001",
    ]);
    expect(names(lists, "Safe-T-Cert")).toEqual(names(lists, "CHAS"));
  });

  it("names SafeContractor when a list takes nothing else", () => {
    const southwark = list({ name: "S", asks: ["safecontractor"] });
    expect(names([...lists, southwark])[0]).toBe("SafeContractor");
  });

  it("never suggests one the firm may already have, or that wouldn't help", () => {
    expect(names([lists[2]], "Constructionline")).toEqual([]);
    expect(names([lists[4], lists[5]])).toEqual([]);
    expect(nextCertificates(lists, null).next).toHaveLength(2);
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
