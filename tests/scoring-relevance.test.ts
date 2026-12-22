import { describe, it, expect } from "vitest";
import { scoreOpportunity } from "@/lib/procurement/scoring";
import type {
  OpportunityRow,
  OrganisationProfileRow,
} from "@/lib/procurement/types";

const profile = (over: Partial<OrganisationProfileRow>) =>
  ({
    cpv_codes: [],
    services: [],
    keywords: [],
    sectors: [],
    regions: [],
    preferred_buyers: [],
    excluded_buyers: [],
    excluded_keywords: [],
    certifications: [],
    accreditations: [],
    ...over,
  }) as unknown as OrganisationProfileRow;

const tender = (cpv_codes: string[], title = "Works") =>
  ({ title, description: null, cpv_codes }) as unknown as OpportunityRow;

const scaffolder = profile({
  cpv_codes: ["45262100"],
  keywords: ["scaffold"],
});

describe("scoring trades tenders", () => {
  it("ranks exact work above a wider category", () => {
    const exact = scoreOpportunity(tender(["45262120"]), scaffolder);
    const wider = scoreOpportunity(tender(["45260000"]), scaffolder);
    expect(exact.fitScore - wider.fitScore).toBe(10);
    expect(wider.relevant).toBe(true);
  });

  it("finds work described in words but coded only as construction", () => {
    const t = tender(["45000000"], "Scaffold hire for council homes");
    expect(scoreOpportunity(t, scaffolder).relevant).toBe(true);
  });

  it("marks unrelated tenders irrelevant, unless the profile is blank", () => {
    const it = tender(["72000000"], "IT support");
    expect(scoreOpportunity(it, scaffolder).relevant).toBe(false);
    expect(scoreOpportunity(it, profile({})).relevant).toBe(true);
  });
});
