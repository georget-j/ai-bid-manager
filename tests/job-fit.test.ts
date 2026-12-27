import { beforeEach, describe, expect, it, vi } from "vitest";
import { firmFacts, fitKey, jobFacts, type JobFit } from "@/lib/job-fit";
import { scoreOpportunity } from "@/lib/procurement/scoring";
import type {
  OpportunityRow,
  OrganisationProfileRow,
} from "@/lib/procurement/types";

const readFits = vi.hoisted(() => vi.fn());
const db = vi.hoisted(() => ({
  rows: [] as Array<{ opportunity_id: string; key: string; fit: unknown }>,
  allowed: true,
}));
vi.mock("@/lib/job-fit-ai", () => ({ readFits }));
vi.mock("@/lib/rate-limit", () => ({
  withinOrgLimit: async () => db.allowed,
}));
vi.mock("@/lib/supabase-service", () => ({
  getServiceSupabase: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ in: async () => ({ data: db.rows, error: null }) }),
      }),
      upsert: async (rows: typeof db.rows) => {
        db.rows.push(...rows);
        return { error: null };
      },
    }),
  }),
}));
// Reaches for a real database as soon as it is loaded.
vi.mock("@/lib/procurement/data", () => ({}));

import { rankJobs } from "@/lib/best-for-you";
import { fitFor } from "@/lib/job-fit-store";

const firm = (more: Partial<OrganisationProfileRow> = {}) =>
  ({
    name: "Smith Roofing",
    cpv_codes: ["45261000"],
    services: ["Roofing", "Flat roofs"],
    keywords: ["roof"],
    sectors: [],
    regions: ["North West England"],
    registered_address: { city: "Manchester", postcode: "M12 5AA" },
    preferred_buyers: [],
    excluded_buyers: [],
    excluded_keywords: [],
    certifications: [],
    accreditations: ["CHAS"],
    memberships: [],
    manufacturer_approvals: [],
    insurance: null,
    employee_count: 15,
    company_size_band: null,
    annual_turnover: null,
    min_contract_value: 20_000,
    max_contract_value: 750_000,
    ...more,
  }) as unknown as OrganisationProfileRow;

const job = (id: string, more: Partial<OpportunityRow> = {}) =>
  ({
    id,
    title: "Roof works",
    description: null,
    lot_titles: null,
    cpv_codes: ["45261000"],
    buyer_name: "Plus Dane Housing",
    buyer_region: null,
    region: "UKD73",
    source_name: "find-tender",
    value_amount: 130_000,
    contract_start_at: null,
    contract_end_at: null,
    framework_flag: false,
    local_only: "",
    deadline_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    ...more,
  }) as unknown as OpportunityRow;

const fit = (more: Partial<JobFit> = {}): JobFit => ({
  work: "main",
  work_note: "New flat roof",
  travel: "near",
  size: "right",
  watch: [],
  must_haves: [],
  ...more,
});

const bauder: JobFit["must_haves"] = [
  {
    kind: "accreditation",
    amount: null,
    names: ["Bauder approved contractor"],
    or_equivalent: false,
    can_get_later: false,
    label: "Bauder approved contractor",
  },
];

describe("what the AI is told", () => {
  it("doesn't get the firm's name or full postcode", () => {
    const told = firmFacts(firm());
    expect(told).toContain("Manchester, M12\n");
    expect(told).not.toContain("Smith");
    expect(told).not.toContain("5AA");
  });

  it("reads a job again only when something it goes by changes", () => {
    const key = fitKey(job("a"), firm());
    expect(fitKey(job("a"), firm({ accreditations: [] }))).toBe(key);
    expect(fitKey(job("a"), firm({ max_contract_value: 50_000 }))).not.toBe(
      key,
    );
    expect(fitKey(job("a", { description: "New" }), firm())).not.toBe(key);
  });

  it("leaves out a made-up value", () => {
    expect(jobFacts(job("a", { value_amount: 1 }))).toContain(
      "Value: not given",
    );
  });
});

describe("ranking with the AI's answers", () => {
  const order = (fits: Record<string, JobFit>) =>
    rankJobs(
      Object.keys(fits).map((id) => job(id)),
      firm(),
      new Map(Object.entries(fits)),
    );

  it("puts the firm's own work close by first", () => {
    const { jobs, leftOut } = order({
      electrical: fit({ work: "none" }),
      far: fit({ travel: "far" }),
      part: fit({ work: "part" }),
      best: fit(),
    });
    expect(jobs.map((j) => j.opp.id)).toEqual(["best", "part", "far"]);
    expect(jobs.map((j) => j.result.recommendedAction)).toEqual([
      "bid",
      "maybe",
      "needs-review",
    ]);
    expect(leftOut).toEqual(["work"]);
  });

  it("says the work first, because Home shows one reason", () => {
    expect(scoreOpportunity(job("a"), firm(), fit()).reasons[0]).toBe(
      "New flat roof",
    );
  });

  it("can't bring back a job the rules leave out", () => {
    const closed = new Date(Date.now() - 86_400_000).toISOString();
    const score = (more: Partial<OpportunityRow>) =>
      scoreOpportunity(job("a", more), firm(), fit());
    expect(score({ value_amount: 5_000_000 }).leftOut).toBe("size");
    expect(score({ region: "UKK30" }).leftOut).toBe("area");
    expect(score({ deadline_at: closed }).fitScore).toBeLessThanOrEqual(30);
  });

  it("ranks by the rules when there is no answer", () => {
    const { jobs } = rankJobs([job("a")], firm(), new Map());
    expect(jobs[0].result).toEqual(scoreOpportunity(job("a"), firm()));
  });
});

describe("what the notice says a firm must have", () => {
  const score = (more: Partial<OrganisationProfileRow>) =>
    scoreOpportunity(job("a"), firm(more), fit({ must_haves: bauder }));

  it("tells a firm that has it, and one we can't tell about", () => {
    expect(
      score({
        manufacturer_approvals: [{ manufacturer: "Bauder" }],
      }).reasons,
    ).toContain("You have what they ask for: Bauder approved contractor");
    expect(score({}).recommendedAction).toBe("maybe");
    expect(score({}).missingRequirements).toContain(
      "They ask for Bauder approved contractor. It isn't in My business.",
    );
  });

  it("isn't a good fit when the firm's own figures fall short", () => {
    const cover = fit({
      must_haves: [
        {
          kind: "public_liability",
          amount: 10_000_000,
          names: [],
          or_equivalent: false,
          can_get_later: false,
          label: "£10 million public liability",
        },
      ],
    });
    const result = scoreOpportunity(
      job("a"),
      firm({ insurance: { public_liability: { amount: 5_000_000 } } } as never),
      cover,
    );
    expect(result.recommendedAction).toBe("needs-review");
    expect(result.risks.join()).toContain(
      "They want £10 million and you have £5 million.",
    );
  });
});

describe("keeping the answers", () => {
  beforeEach(() => {
    db.rows = [];
    db.allowed = true;
    readFits.mockReset();
    readFits.mockImplementation(
      async (_firm, jobs: OpportunityRow[]) =>
        new Map(jobs.map((j) => [j.id, fit()])),
    );
  });

  it("asks once, then again when the firm's details change", async () => {
    await fitFor("org", firm(), job("a"));
    await fitFor("org", firm(), job("a"));
    expect(readFits).toHaveBeenCalledTimes(1);
    db.rows = db.rows.slice(-1);
    await fitFor("org", firm({ employee_count: 3 }), job("a"));
    expect(readFits).toHaveBeenCalledTimes(2);
  });

  it("carries on without an answer when the AI is off or the firm is at its limit", async () => {
    readFits.mockResolvedValue(new Map());
    expect(await fitFor("org", firm(), job("a"))).toBeUndefined();
    expect(db.rows).toEqual([]);
    db.allowed = false;
    readFits.mockClear();
    expect(await fitFor("org", firm(), job("a"))).toBeUndefined();
    expect(readFits).not.toHaveBeenCalled();
  });
});
