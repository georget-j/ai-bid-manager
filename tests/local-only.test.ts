import { describe, expect, it } from "vitest";
import { isBasedNear, readLocalOnly } from "@/lib/local-only";
import { normalizeOcdsRelease } from "@/lib/procurement/normalizers/ocds";
import { scoreOpportunity } from "@/lib/procurement/scoring";
import type {
  OpportunityRow,
  OrganisationProfileRow,
} from "@/lib/procurement/types";

const RULE =
  "Wigan Council has elected to reserve this competition to Contractors based within the Wigan Borough or within the county of Greater Manchester. Submissions from organisations based outside of this boundary will not be considered.";
const tender = {
  title: "Ashton Library roof",
  otherRequirements: {
    reservedParticipationLocation: { description: "Greater Manchester" },
  },
  lots: [
    {
      id: "1",
      selectionCriteria: {
        criteria: [
          {
            description: `${RULE}\nThe Council has prepared this information in good faith.`,
          },
        ],
      },
    },
  ],
};

describe("jobs only local firms can bid for", () => {
  it("reads the place and the buyer's rule, without the rest", () => {
    expect(readLocalOnly(tender)).toEqual({
      place: "Greater Manchester",
      words: RULE,
    });
    expect(
      normalizeOcdsRelease(
        { ocid: "o", id: "1-2026", tag: ["tender"], tender },
        "find-tender",
      ).localOnly?.place,
    ).toBe("Greater Manchester");
  });

  it("says nothing when anyone can bid", () => {
    expect(readLocalOnly({ lots: tender.lots })).toBeNull();
  });

  it("compares the firm's postcode, and doesn't guess without one", () => {
    expect(isBasedNear("Greater Manchester", "WN4 9QA")).toBe("near");
    expect(isBasedNear("Greater Manchester", "LE2 5AB")).toBe("far");
    expect(isBasedNear("Greater Manchester", null)).toBeNull();
    expect(isBasedNear("the buyer's area", "LE2 5AB")).toBeNull();
  });

  it("warns first, and never calls it a good fit for a firm elsewhere", () => {
    const score = (local_only: string | null, postcode?: string) =>
      scoreOpportunity(
        {
          title: "Flat roofing",
          description: null,
          cpv_codes: ["45261210"],
          deadline_at: new Date(Date.now() + 40 * 86_400_000).toISOString(),
          value_amount: 100_000,
          local_only,
        } as unknown as OpportunityRow,
        {
          cpv_codes: ["45261210"],
          services: ["Flat roofing"],
          keywords: ["roofing"],
          sectors: [],
          regions: [],
          preferred_buyers: [],
          excluded_buyers: [],
          excluded_keywords: [],
          certifications: [],
          accreditations: [],
          registered_address: postcode ? { postcode } : null,
        } as unknown as OrganisationProfileRow,
      );
    expect(score(null, "LE2 5AB").recommendedAction).toBe("bid");
    expect(score("Greater Manchester", "WN4 9QA").recommendedAction).toBe(
      "bid",
    );
    expect(score("Greater Manchester").recommendedAction).toBe("maybe");
    const far = score("Greater Manchester", "LE2 5AB");
    expect(far.recommendedAction).toBe("needs-review");
    expect(far.risks[0]).toBe(
      "Only firms based in Greater Manchester can bid. Your address looks to be outside it.",
    );
  });
});
