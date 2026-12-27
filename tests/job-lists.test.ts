import { describe, expect, it } from "vitest";
import { formatClosing, jobDaysLeft } from "@/lib/dates";
import { shortPounds } from "@/lib/money";
import { withoutMarkdown } from "@/lib/plain-text";
import { scoreOpportunity } from "@/lib/procurement/scoring";

describe("days left on a job", () => {
  const now = new Date("2026-12-24T16:40:00Z");
  it.each([
    ["2027-01-06T12:00:00Z", 13],
    ["2027-01-07T12:00:00Z", 14],
    ["2026-12-25T09:00:00Z", 1],
    ["2026-12-24T17:00:00Z", 0],
    ["2026-12-24T12:00:00Z", -1],
    // No time given, so it lasts all day.
    ["2026-12-24T00:00:00Z", 0],
    ["2026-12-23T23:00:00Z", -1],
  ])("%s is %i", (closes, days) => {
    expect(jobDaysLeft(closes, now)).toBe(days);
  });

  it("goes by the UK clock in summer", () => {
    expect(
      jobDaysLeft("2027-07-01T23:30:00Z", new Date("2027-07-01T12:00:00Z")),
    ).toBe(1);
  });

  it("shows the time when there is one", () => {
    expect(formatClosing("2027-01-22T12:00:00Z")).toBe(
      "22 January 2027, 12 noon",
    );
    expect(formatClosing("2027-07-01T16:00:00Z")).toBe("1 July 2027, 17:00");
    expect(formatClosing("2027-01-22T00:00:00Z")).toBe("22 January 2027");
  });
});

it("shortens pounds", () => {
  expect(
    [250_000, 999_990, 1_500_000, 26_400_000, 2_000_000_000, 950].map(
      shortPounds,
    ),
  ).toEqual(["£250k", "£1m", "£1.5m", "£26.4m", "£2bn", "£950"]);
});

it("takes formatting marks out of AI text", () => {
  expect(
    withoutMarkdown(
      "## Who they are\n**Hull** council\n- [Site](https://a.gov.uk/x)\n2 * 3",
    ),
  ).toBe("Who they are\nHull council\n• Site\n2 * 3");
});

describe("best for you", () => {
  const roofer = {
    cpv_codes: ["45261000"],
    services: ["Flat roofs"],
    keywords: ["roof"],
    certifications: [],
    accreditations: [],
    regions: [],
    sectors: [],
    preferred_buyers: [],
    excluded_keywords: [],
    excluded_buyers: [],
  };
  const relevant = (title: string, description: string, code: string) =>
    scoreOpportunity(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      { title, description, cpv_codes: [code] } as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      roofer as any,
    ).relevant;

  it("leaves out building work that only mentions a roof", () => {
    const planters = "Planters take water from the roof of properties";
    expect(relevant("Drainage planters", planters, "45200000")).toBe(false);
    expect(relevant("Asbestos removal", "", "45260000")).toBe(false);
    expect(relevant("Footway improvements", "", "45233000")).toBe(false);
  });

  it("keeps roofing by name, code or description", () => {
    expect(relevant("New roof at a school", "", "45000000")).toBe(true);
    expect(relevant("Works at a school", "", "45261210")).toBe(true);
    expect(
      relevant("Block of flats", "Replace pitched roof coverings", "45450000"),
    ).toBe(true);
  });
});
