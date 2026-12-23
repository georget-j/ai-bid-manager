import { describe, expect, it } from "vitest";
import { FOCUS_TENDER_FILTER } from "@/lib/focus";
import {
  ROOF_KINDS,
  hasRules,
  isHeritageRoofWork,
  jobSize,
  pickedRoofKinds,
  tenderFilterFor,
  toggleRoofKind,
  whyNot,
  type Firm,
  type Job,
} from "@/lib/firm-jobs";
import { scoreOpportunity } from "@/lib/procurement/scoring";
import type {
  OpportunityRow,
  OrganisationProfileRow,
} from "@/lib/procurement/types";

const [FLAT, PITCHED, HERITAGE] = ROOF_KINDS;
const DAY = 86_400_000;

const firm = (more: Partial<OrganisationProfileRow> = {}) =>
  ({
    cpv_codes: ["45261000"],
    services: ["Roofing"],
    keywords: ["roof", "reroof", "guttering"],
    sectors: [],
    regions: [],
    preferred_buyers: [],
    excluded_buyers: [],
    excluded_keywords: [],
    certifications: [],
    accreditations: [],
    min_contract_value: null,
    max_contract_value: null,
    annual_turnover: null,
    insurance: null,
    ...more,
  }) as unknown as OrganisationProfileRow;

const job = (title: string, more: Partial<OpportunityRow> = {}) =>
  ({
    title,
    description: null,
    lot_titles: null,
    cpv_codes: ["45261000"],
    buyer_name: "Leeds City Council",
    buyer_region: null,
    region: "UKE42",
    source_name: "find-tender",
    value_amount: null,
    contract_start_at: null,
    contract_end_at: null,
    framework_flag: false,
    deadline_at: new Date(Date.now() + 30 * DAY).toISOString(),
    ...more,
  }) as unknown as OpportunityRow;

const about = (j: Job, f: Firm) => whyNot(j, f)?.about ?? null;

describe("job size", () => {
  const small = firm({ min_contract_value: 5_000, max_contract_value: 30_000 });
  const sized = (value: number | null, more: Partial<OpportunityRow> = {}) =>
    job("Roof repairs", { value_amount: value, ...more });

  it("leaves out jobs too big or too small for the firm", () => {
    expect(about(sized(8_000), small)).toBeNull();
    expect(about(sized(650_000), small)).toBe("size");
    expect(about(sized(1_200), small)).toBe("size");
    expect(about(sized(650_000), firm())).toBeNull();
  });

  it("keeps jobs whose value isn't given, including £0 and £1", () => {
    for (const v of [null, 0, 1]) expect(about(sized(v), small)).toBeNull();
  });

  it("judges a long contract by the year", () => {
    const threeYears = {
      contract_start_at: "2027-04-01T00:00:00Z",
      contract_end_at: "2030-03-31T00:00:00Z",
    };
    expect(about(sized(81_000, threeYears), small)).toBeNull();
    expect(about(sized(120_000, threeYears), small)).toBe("size");
    const big = scoreOpportunity(
      sized(11_250_000, threeYears),
      firm({ annual_turnover: 18_000_000 }),
    );
    expect(big.risks.join()).not.toContain("turnover");
  });

  it("isn't put off by the total of a framework or of several lots", () => {
    expect(about(sized(9e6, { framework_flag: true }), small)).toBeNull();
    expect(
      about(sized(9e6, { lot_titles: "Roofing | Windows" }), small),
    ).toBeNull();
    expect(
      about(sized(9e6, { lot_titles: "Roofing at the depot" }), small),
    ).toBe("size");
  });

  it("copes with dates that are missing or the wrong way round", () => {
    expect(
      jobSize(
        sized(10_000, {
          contract_start_at: "2030-01-01",
          contract_end_at: "2027-01-01",
        }),
      )?.yearly,
    ).toBe(10_000);
    expect(
      jobSize(sized(10_000, { contract_end_at: "2030-01-01" }))?.yearly,
    ).toBe(10_000);
  });
});

describe("words and buyers to leave out", () => {
  it("goes by whole words in the title", () => {
    const f = firm({ excluded_keywords: ["solar", "art", " "] });
    expect(about(job("Roof repairs and solar panels"), f)).toBe("word");
    expect(about(job("Part roof renewal"), f)).toBeNull();
  });

  it("keeps a job that only mentions the word further down, but low", () => {
    const f = firm({ excluded_keywords: ["asbestos"] });
    const j = job("Roof renewal", {
      description: "An asbestos survey is held.",
    });
    expect(whyNot(j, f)).toBeNull();
    const result = scoreOpportunity(j, f);
    expect(result.leftOut).toBeNull();
    expect(result.recommendedAction).toBe("do-not-bid");
  });

  it("leaves out buyers", () => {
    const f = firm({ excluded_buyers: ["leeds city"] });
    expect(about(job("Roof repairs"), f)).toBe("buyer");
  });
});

describe("flat or pitched", () => {
  const flat = firm({ services: ["Roofing", FLAT] });
  const pitched = firm({ services: ["Roofing", PITCHED] });
  const both = firm({ services: ["Roofing", FLAT, PITCHED] });

  it.each([
    "Slate and tile roof renewal",
    "Re-tiling of 40 homes",
    "Replacement of roof tiles",
    "Church spire repairs",
  ])("%s isn't for a flat roofer", (title) => {
    expect(about(job(title), flat)).toBe("kind");
    for (const f of [pitched, both, firm()])
      expect(about(job(title), f)).toBeNull();
  });

  it.each(["Flat roof replacement", "Single-ply roof overlay", "EPDM roofing"])(
    "%s isn't for a slate and tile roofer",
    (title) => {
      expect(about(job(title), pitched)).toBe("kind");
      for (const f of [flat, both, firm()])
        expect(about(job(title), f)).toBeNull();
    },
  );

  it.each([
    "Roof repairs",
    "Flat and pitched roof renewal",
    "Roof renewal and new ceiling tiles",
  ])("%s suits either", (title) => {
    expect(about(job(title), flat)).toBeNull();
    expect(about(job(title), pitched)).toBeNull();
  });

  it("reads the description before leaving anything out", () => {
    const j = job("Slate roof renewal", {
      description: "Includes the flat roof over the kitchen.",
    });
    expect(about(j, flat)).toBeNull();
  });

  it("doesn't guess from services the firm typed itself", () => {
    const typed = firm({ services: ["Flat roofing"] });
    expect(about(job("Slate roof renewal"), typed)).toBeNull();
  });

  it("keeps the picks with the firm's other services", () => {
    const picked = toggleRoofKind(["Roofing"], FLAT);
    expect(pickedRoofKinds(picked)).toEqual([FLAT]);
    expect(toggleRoofKind(picked, FLAT)).toEqual(["Roofing"]);
    expect(hasRules(flat)).toBe(true);
    expect(hasRules(both)).toBe(false);
  });
});

describe("churches and listed buildings", () => {
  const heritage = firm({ services: ["Roofing", HERITAGE] });

  // Real notices the roofing rule misses, shortened.
  const missed: Array<[string, string[], string]> = [
    [
      "St Oswald's Church, Coney Hill: To prepare for a Sustainable Future",
      ["45212361"],
      "Roof Repairs - repairs to clay tiling, timber soffits",
    ],
    [
      "27 MARKET PLACE, DEWSBURY - INTERNAL & EXTERNAL REPAIRS TO LISTED BUILDING",
      ["45262700"],
      "works to include new pitched slate and felt flat roofing works",
    ],
    [
      "Repair Works to Heritage Site - Ellesmere Yard",
      ["45212350"],
      "the works involve, roofing, joinery, internal fit outs",
    ],
  ];

  it.each(missed)("finds %s", (title, cpv_codes, description) => {
    const j = job(title, { cpv_codes, description });
    expect(isHeritageRoofWork(j)).toBe(true);
    const result = scoreOpportunity(j, heritage);
    expect(result.relevant).toBe(true);
    expect(result.recommendedAction).not.toBe("do-not-bid");
  });

  it.each([
    ["Church hall heating", "New boiler with a flue through the roof."],
    ["Church Road flats", "Replacement roofing to three blocks."],
    ["Churchill House", "New roof covering."],
    ["Heritage centre exhibition", "Displays and signs."],
    ["Family support", "A lead worker for each family. Repairs to a roof."],
  ])("leaves out %s", (title, description) => {
    expect(
      isHeritageRoofWork(job(title, { cpv_codes: ["45000000"], description })),
    ).toBe(false);
  });

  it("only changes the search for firms that pick it", () => {
    for (const f of [null, firm(), firm({ services: [FLAT] })])
      expect(tenderFilterFor(f)).toBe(FOCUS_TENDER_FILTER);
    expect(tenderFilterFor(heritage).heritage).toBeDefined();
  });
});

describe("how a job is rated", () => {
  const local = firm({
    regions: ["Yorkshire and the Humber"],
    min_contract_value: 500,
    max_contract_value: 30_000,
  });
  const repair = job("Roof repairs at a village hall", { value_amount: 8_000 });

  it("doesn't mark down a small firm for having no certificates", () => {
    const result = scoreOpportunity(repair, local);
    expect(result.recommendedAction).toBe("bid");
    expect(result.missingRequirements.join()).toContain("CHAS");
    const certified = { ...local, accreditations: ["CHAS", "SafeContractor"] };
    expect(scoreOpportunity(repair, certified).fitScore).toBe(result.fitScore);
  });

  it("leaves out jobs outside the firm's areas", () => {
    const away = job("Roof repairs", { region: "UKM82" });
    expect(scoreOpportunity(away, local).leftOut).toBe("area");
    expect(scoreOpportunity(repair, local).leftOut).toBeNull();
    const unsaid = job("Roof repairs", { region: null });
    expect(scoreOpportunity(unsaid, local).leftOut).toBeNull();
  });

  it("puts a job that names the work above one that only mentions it", () => {
    const mention = job("New library", {
      cpv_codes: ["45210000"],
      description: "Includes the roof.",
      value_amount: 8_000,
    });
    const [a, b] = [repair, mention].map((j) => scoreOpportunity(j, local));
    expect(a.fitScore).toBeGreaterThan(b.fitScore);
    expect(b.recommendedAction).toBe("needs-review");
  });

  it("talks to a roofer, not a procurement team", () => {
    const { reasons, risks, missingRequirements } = scoreOpportunity(
      job("Roof repairs", { description: "Public liability insurance needed" }),
      local,
    );
    expect([...reasons, ...risks, ...missingRequirements].join()).not.toMatch(
      /CPV|\d{8}|readiness|organisation profile/i,
    );
  });
});
