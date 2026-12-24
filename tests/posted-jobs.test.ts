import { describe, expect, it } from "vitest";
import {
  coverProblem,
  CUSTOMER_KINDS,
  dateProblem,
  EMPTY_OFFER,
  EMPTY_POSTED_JOB,
  firstProblem,
  OfferSchema,
  offerTotals,
  PostedJobSchema,
  questionsFor,
  thingsToCheck,
  toPublicRow,
  type PostedJob,
} from "@/lib/posted-jobs";
import { isInPlaces, placeLabel } from "@/lib/procurement/places";

const typed = {
  ...EMPTY_POSTED_JOB,
  kind: "agent" as const,
  title: "Replace flat roof on 12 flats",
  work: "Felt roof from 1998, about 220 square metres, leaking in two flats.",
  roof: "Flat",
  leaking: "Yes" as const,
  town: "Maidstone, Kent",
  postcode: "me14 1xx",
  address: "Example Court, 1 Sample Road",
  answers: { leaseholders: "Yes" },
  prices_by: "2027-02-01",
  budget: "40k",
  cover: 5_000_000,
  organisation: "Sample Lettings",
  name: "Sam Example",
  phone: "01632 960000",
  email: "sam@sample-lettings.example",
};
const job = (change = {}): PostedJob =>
  PostedJobSchema.parse({ ...typed, ...change });
const accepts = (change = {}) =>
  PostedJobSchema.safeParse({ ...typed, ...change }).success;

describe("posting a job", () => {
  it("asks each kind of customer something of its own", () => {
    expect(accepts()).toBe(true);
    for (const { key } of CUSTOMER_KINDS)
      expect(questionsFor(key).length, key).toBeGreaterThan(0);
    // A homeowner isn't asked for a survey they won't have.
    expect(questionsFor("home").map((q) => q.key)).toEqual(["listed"]);
  });

  it("makes a public body say it has dealt with Find a Tender", () => {
    expect(accepts({ kind: "public", answers: {} })).toBe(false);
    expect(accepts({ kind: "public", answers: { find_a_tender: "Yes" } })).toBe(
      true,
    );
  });

  it("refuses what a roofer couldn't use", () => {
    for (const bad of [
      { kind: "" },
      { organisation: " " },
      { postcode: "Maidstone" },
      { postcode: "ZZ1 1ZZ" },
      { phone: "ring me" },
      { email: "sam" },
      { budget: "about forty" },
      { answers: { leaseholders: "Maybe" } },
    ])
      expect(accepts(bad), JSON.stringify(bad)).toBe(false);
  });

  it("shows only the problems on the step someone is on", () => {
    const blank = { ...EMPTY_POSTED_JOB };
    expect(firstProblem(blank, ["kind", "organisation"])).toBe(
      "Say who you are.",
    );
    // Later steps are still empty, and this one is found all the same.
    expect(
      firstProblem({ ...blank, kind: "church" }, ["kind", "organisation"]),
    ).toMatch(/organisation/);
    expect(
      firstProblem({ ...blank, kind: "home" }, ["kind", "organisation"]),
    ).toBeNull();
  });

  it("needs a date with time to reply, but not too far off", () => {
    const now = Date.parse("2027-01-10T12:00:00Z");
    expect(dateProblem("2027-01-10", now)).toMatch(/a day/);
    expect(dateProblem("2027-01-24", now)).toBeNull();
    expect(dateProblem("2027-09-01", now)).toMatch(/90 days/);
  });
});

describe("what roofers see", () => {
  it("never holds the address, the full postcode or how to reach the customer", () => {
    for (const { key } of CUSTOMER_KINDS) {
      const answers = key === "public" ? { find_a_tender: "Yes" } : {};
      const row = JSON.stringify(
        toPublicRow("id", job({ kind: key, answers }), "2027-02-01"),
      );
      for (const secret of [
        typed.address,
        typed.name,
        typed.phone,
        typed.email,
        /me14 ?1xx/i,
      ])
        expect(row, key).not.toMatch(secret);
    }
  });

  it("names an organisation but not a private person", () => {
    const name = (kind: string) =>
      toPublicRow("id", job({ kind, answers: {} }), "").buyer_name;
    expect(name("agent")).toBe("Sample Lettings");
    expect(name("home")).toBeNull();
    expect(name("landlord")).toBeNull();
  });

  it("is in the right area for matching", () => {
    const row = toPublicRow("id", job(), "");
    expect(row.region).toBe("Maidstone, Kent ME14, South East England");
    expect(placeLabel(row)).toBe("Maidstone, Kent ME14, South East England");
    expect(isInPlaces(row, ["South East England"])).toBe(true);
    expect(isInPlaces(row, ["Scotland"])).toBe(false);
    expect(row.value_amount).toBe(40000);
  });
});

describe("the check for fakes", () => {
  it("points out what to look at", () => {
    expect(thingsToCheck(job(), 0)).toEqual([]);
    expect(
      thingsToCheck(
        job({
          work: "Great prices at www.example.com or ring 01632 960 000 today",
          email: "sample.school@gmail.com",
        }),
        2,
      ),
    ).toHaveLength(4);
  });
});

describe("a roofer's price", () => {
  const price = {
    ...EMPTY_OFFER,
    parts: { access: "1,200", strip: "", roof: "£4,000.50", other: "" },
    vat: "20" as const,
    not_included: "Rotten timber",
    start: "March",
    contact: "Dan",
    phone: "01632 960001",
    email: "dan@example.com",
  };

  it("adds up, with VAT", () => {
    expect(offerTotals(price)).toEqual({
      net: 520050,
      vat: 104010,
      total: 624060,
    });
  });

  it("has to say what isn't included, and can't be nothing or less", () => {
    const ok = (change = {}) =>
      OfferSchema.safeParse({ ...price, ...change }).success;
    expect(ok()).toBe(true);
    expect(ok({ not_included: "" })).toBe(false);
    expect(ok({ vat: "" })).toBe(false);
    expect(ok({ parts: EMPTY_OFFER.parts })).toBe(false);
    expect(ok({ parts: { ...price.parts, other: "-50" } })).toBe(false);
    // Asking to see the job needs only a way to reach the firm.
    expect(
      ok({
        ...EMPTY_OFFER,
        ...{ type: "visit" },
        contact: "Dan",
        phone: price.phone,
        email: price.email,
      }),
    ).toBe(true);
  });

  it("compares the firm's cover with what was asked for", () => {
    const has = (amount: number, expires_at: string | null = null) =>
      coverProblem({ cover: { amount, expires_at } }, 5e6, "2027-01-10");
    expect(has(5e6)).toBeNull();
    expect(has(2e6)).toMatch(/Less/);
    expect(has(5e6, "2027-01-09")).toMatch(/run out/);
    expect(coverProblem({ cover: null }, 5e6, "2027-01-10")).toMatch(/said/);
    expect(coverProblem({ cover: null }, 0, "2027-01-10")).toBeNull();
  });
});
