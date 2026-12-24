import { describe, expect, it } from "vitest";
import { buyersIn, groupByBuyer, type AwardRow } from "@/lib/buyers-near";
import { writeIntroduction } from "@/lib/introduction";
import { hashPayload } from "@/lib/procurement/hash";
import { withSteadyIds } from "@/lib/procurement/connectors/proactis";
import { howBought, readAward } from "@/lib/procurement/normalizers/award";
import { normalizeOcdsRelease } from "@/lib/procurement/normalizers/ocds";
import type { OrganisationProfileRow } from "@/lib/procurement/types";
import { EMPTY_PACK } from "@/lib/supplier-pack/types";

const NOW = new Date("2026-12-24T12:00:00Z");

describe("steady ids", () => {
  const release = (place: number, org: number) => ({
    id: `rls-${place}-NOV568050`,
    ocid: "ocds-1",
    parties: [{ id: `org-${org}` }, { id: `org-${org + 1}` }],
    buyer: { id: `org-${org}` },
    awards: [{ suppliers: [{ id: `org-${org + 1}`, name: "A Roofer" }] }],
    bids: { statistics: [{ id: `${org * 3}`, measure: "bids", value: 8 }] },
  });

  it("reads a notice the same wherever it is in the list", () => {
    const a = withSteadyIds(release(2, 427));
    expect(a.id).toBe("NOV568050");
    expect(a.buyer.id).toBe(a.parties[0].id);
    expect(a.awards[0].suppliers[0].id).toBe(a.parties[1].id);
    expect(hashPayload(a)).toBe(hashPayload(withSteadyIds(release(11, 502))));
  });
});

describe("award facts", () => {
  it("reads how the firm was found from the sources' own words", () => {
    const how = (
      procurementMethod?: string,
      procurementMethodDetails?: string,
    ) => howBought({ procurementMethod, procurementMethodDetails });
    expect(how("limited", "Below threshold - limited competition")).toBe(
      "invited",
    );
    expect(how("limited", "Competitive quotation (below threshold)")).toBe(
      "invited",
    );
    expect(how("direct", "Below threshold - without competition")).toBe(
      "direct",
    );
    expect(
      how(
        "limited",
        "Award procedure without prior publication of a call for competition",
      ),
    ).toBe("direct");
    expect(how("selective", "Below threshold - award under framework")).toBe(
      "list",
    );
    expect(how("selective", "Call-off from a dynamic purchasing system")).toBe(
      "list",
    );
    expect(how("open", "Below threshold - open competition")).toBe(
      "advertised",
    );
    expect(
      how("selective", "Negotiated procedure with prior call for competition"),
    ).toBe("advertised");
    expect(how(undefined, "Below threshold - unknown")).toBeNull();
  });

  // The shape of Find a Tender notice 111583-2026.
  const release = {
    id: "111583-2026",
    tag: ["award", "contract"],
    date: "2026-11-25T12:02:53Z",
    buyer: { name: "Somerset NHS" },
    tender: {
      title: "Roof overcladding",
      procurementMethod: "limited",
      procurementMethodDetails: "Below threshold - limited competition",
    },
    awards: [{ suppliers: [{ name: "CGW Contractors " }] }],
    contracts: [
      {
        period: {
          startDate: "2026-11-16T00:00:00Z",
          endDate: "2027-03-31T23:59:59+01:00",
        },
        value: { amountGross: 449319.8, amount: 374433.17, currency: "GBP" },
        documents: [
          {
            documentType: "contractNotice",
            url: "https://www.find-tender.service.gov.uk/Notice/111583-2026",
          },
        ],
      },
    ],
  };

  it("keeps the winner, the price before VAT, the dates and the notice", () => {
    expect(normalizeOcdsRelease(release, "find-tender")).toMatchObject({
      winners: ["CGW Contractors"],
      howBought: "invited",
      valueAmount: 374433.17,
      contractStartAt: "2026-11-16T00:00:00Z",
      contractEndAt: "2027-03-31T23:59:59+01:00",
      sourceUrl: "https://www.find-tender.service.gov.uk/Notice/111583-2026",
    });
  });

  it("doesn't add up the same amount for each firm on a framework", () => {
    const value = { amount: 500_000, currency: "GBP" };
    expect(readAward({ contracts: [{ value }, { value }] }).value).toBe(
      500_000,
    );
    expect(
      readAward({ awards: [{ value }, { value: { amount: 100_000 } }] }).value,
    ).toBe(600_000);
    expect(readAward({}).value).toBeNull();
  });

  it("leaves tenders as they were", () => {
    const tender = normalizeOcdsRelease(
      { ...release, tag: ["tender"], awards: [], contracts: [] },
      "find-tender",
    );
    expect(tender).not.toHaveProperty("winners");
    expect(tender.sourceUrl).toBeNull();
  });
});

const row = (over: Partial<AwardRow>): AwardRow => ({
  id: "1",
  title: "Library roof",
  buyer_name: "Kent County Council",
  buyer_region: null,
  region: "UKJ42",
  source_name: "find-tender",
  source_notice_id: "111583-2026",
  source_url: null,
  cpv_codes: [],
  lot_titles: null,
  value_amount: null,
  winners: null,
  how_bought: null,
  published_at: "2026-11-01T00:00:00Z",
  contract_start_at: null,
  contract_end_at: null,
  ...over,
});

describe("buyers near you", () => {
  it("puts one buyer's contracts together, once each, busiest buyer first", () => {
    const buyers = groupByBuyer(
      [
        row({ id: "a", buyer_name: "Dover District Council" }),
        row({ id: "b", published_at: "2026-10-01T00:00:00Z" }),
        row({
          id: "c",
          buyer_name: "KENT COUNTY COUNCIL",
          winners: ["A Roofer"],
        }),
        row({
          id: "d",
          title: "School re-roof",
          published_at: "2026-12-01T00:00:00Z",
        }),
      ],
      NOW,
    );
    expect(buyers.map((b) => [b.name, b.jobs.map((j) => j.id)])).toEqual([
      ["Kent County Council", ["d", "c"]],
      ["Dover District Council", ["a"]],
    ]);
  });

  it("leaves out work that isn't roofing", () => {
    const kept = (over: Partial<AwardRow>) =>
      groupByBuyer([row(over)], NOW).length;
    expect(kept({ title: "Rooftop Housing Group asset management" })).toBe(0);
    expect(
      kept({ title: "Boilers", cpv_codes: ["45331000", "45261000"] }),
    ).toBe(0);
    expect(kept({ title: "Planned works", cpv_codes: ["45261910"] })).toBe(1);
    expect(
      kept({ title: "Planned works", lot_titles: "Heating | Roofing" }),
    ).toBe(1);
  });

  it("says a contract may come up again only if it is ongoing work still running", () => {
    const until = (
      start: string,
      end: string,
      title = "Responsive roof repairs",
    ) =>
      groupByBuyer(
        [row({ title, contract_start_at: start, contract_end_at: end })],
        NOW,
      )[0].jobs[0].runsUntil;
    // One school's roof, with a year to put faults right.
    expect(
      until("2026-07-19", "2027-08-28", "Roof works at St Anne's"),
    ).toBeNull();
    expect(until("2024-12-01", "2028-11-30", "Roofing")).toBe("2028-11-30");
    expect(until("2026-01-01", "2027-06-30")).toBe("2027-06-30");
    expect(until("2026-11-01", "2027-02-28")).toBeNull();
    expect(until("2024-01-01", "2026-06-30")).toBeNull();
  });

  it("shows only contracts in the area picked", () => {
    const buyers = groupByBuyer(
      [
        row({ id: "kent" }),
        row({ id: "leeds", title: "Leeds roof", region: "UKE42" }),
        row({ id: "none", buyer_name: "No place given", region: null }),
      ],
      NOW,
    );
    expect(buyersIn(buyers, []).length).toBe(2);
    const [kent, ...rest] = buyersIn(buyers, ["South East England"]);
    expect(rest).toEqual([]);
    expect(kent.jobs.map((j) => j.id)).toEqual(["kent"]);
  });
});

describe("the letter", () => {
  const buyer = groupByBuyer([row({})], NOW)[0];

  it("says only what the firm has told us", () => {
    const profile = {
      name: "Harbour Roofing",
      regions: ["Kent", "London"],
      insurance: {
        public_liability: { amount: 5_000_000 },
        employers_liability: { amount: 10_000_000, expires_at: "2026-01-01" },
      },
      accreditations: ["CHAS"],
      certifications: [],
      memberships: ["NFRC"],
    } as unknown as OrganisationProfileRow;
    const { body, missing } = writeIntroduction(
      buyer,
      profile,
      {
        ...EMPTY_PACK,
        past_jobs: [{ work: "Re-roofed 12 flats", client: "Ribble Homes" }],
      },
      NOW,
    );
    expect(body).toContain(
      "Harbour Roofing, a roofing contractor working in Kent and London",
    );
    expect(body).toContain("“Library roof” in November 2026");
    expect(body).toContain("Public liability insurance: £5 million");
    expect(body).not.toContain("Employers’ liability");
    expect(body).toContain("Accreditations: CHAS and NFRC");
    expect(body).toContain("Past job: Re-roofed 12 flats for Ribble Homes\n");
    expect(missing).toEqual([]);
  });

  it("leaves gaps to fill for a firm with no details", () => {
    const { body, missing } = writeIntroduction(buyer, null, EMPTY_PACK, NOW);
    expect(body).toContain("[your business name]");
    expect(body).not.toContain("About us");
    expect(missing).toEqual(["your insurance", "past jobs"]);
  });
});
