import { describe, expect, it } from "vitest";
import {
  isInPlaces,
  placeLabel,
  placeSearch,
  regionOfPostcode,
} from "@/lib/procurement/places";
import { matchesRule } from "@/lib/procurement/alerts";
import { UK_REGIONS } from "@/app/profile/form-state";

/** Would a search for `typed` find a tender stored with `region`? */
function finds(typed: string, region: string) {
  return placeSearch(typed).terms.some((t) =>
    region.toLowerCase().includes(t.toLowerCase()),
  );
}

describe("placeLabel", () => {
  it.each([
    ["UKG13", "Herefordshire, Worcestershire and Warwickshire, West Midlands"],
    ["UKJ4", "Kent, South East England"],
    ["TLI44", "London"],
    ["UKN0", "Northern Ireland"],
    ["UKG, UKF", "West Midlands, East Midlands"],
    ["UK", "Anywhere in the UK"],
    ["United Kingdom", "Anywhere in the UK"],
    ["Swindon, South West England", "Swindon, South West England"],
    ["Devon CC", "Devon CC, South West England"],
    ["North West (England)", "North West"],
    ["Bristol, City of", "Bristol, City of, South West England"],
    ["UKC, UKD, UKE, UKF, UKG, UKH, UKI, UKJ, UKK", "Anywhere in England"],
    ["Paris", "Paris"],
    ["NEWCASTLE UPON TYNE", "Newcastle upon Tyne, North East England"],
    ["Hackney and Newham", "Hackney and Newham, London"],
    [
      "Dorset and Somerset, Kent, Wiltshire CC, East Sussex CC, Brighton and Hove, Devon",
      "South East England, South West England",
    ],
  ])("%s", (region, label) => {
    expect(placeLabel({ region })).toBe(label);
  });

  it("uses the buyer's place when the work's isn't given", () => {
    expect(placeLabel({ region: null, buyer_region: "UKE4" })).toBe(
      "West Yorkshire, Yorkshire and the Humber",
    );
    expect(placeLabel({ region: null })).toBeNull();
  });
});

describe("isInPlaces", () => {
  it("knows every region offered on the profile", () => {
    const codes = [..."CDEFGHIJKLMN"].map((l) => `UK${l}1`);
    for (const wanted of UK_REGIONS) {
      expect(codes.some((region) => isInPlaces({ region }, [wanted]))).toBe(
        true,
      );
    }
  });

  it("tells inside from outside, whatever the source wrote", () => {
    expect(isInPlaces({ region: "UKG13" }, ["West Midlands"])).toBe(true);
    expect(isInPlaces({ region: "UKG13" }, ["England"])).toBe(true);
    expect(isInPlaces({ region: "UKG13" }, ["Wales", "Scotland"])).toBe(false);
    expect(isInPlaces({ region: "Devon CC" }, ["South West England"])).toBe(
      true,
    );
    expect(
      isInPlaces({ region: "North East Lincolnshire" }, ["North East England"]),
    ).toBe(false);
  });

  it("reads a Scottish town as Scotland only on the Scottish site", () => {
    const region = "Kilwinning";
    expect(
      isInPlaces({ region, source_name: "public-contracts-scotland" }, [
        "Scotland",
      ]),
    ).toBe(true);
    expect(isInPlaces({ region }, ["Scotland"])).toBeNull();
  });

  it("can't say for the whole UK or no place", () => {
    expect(isInPlaces({ region: "UK" }, ["Wales"])).toBeNull();
    expect(isInPlaces({ region: null }, ["Wales"])).toBeNull();
  });
});

describe("placeSearch", () => {
  it("finds codes and names from a region, county or city", () => {
    expect(finds("West Midlands", "UKG13")).toBe(true);
    expect(finds("west midlands", "Birmingham")).toBe(true);
    expect(finds("Kent", "UKJ42")).toBe(true);
    expect(finds("Birmingham", "UKG31")).toBe(true);
    expect(finds("Hull", "UKE11")).toBe(true);
    expect(finds("England", "UKC21")).toBe(true);
    expect(finds("BN1 1AA", "UKJ21")).toBe(true);
    expect(finds("West Midlands", "UKM82")).toBe(false);
    expect(finds("Kent", "UKJ21")).toBe(false);
  });

  it("includes the Scottish site for Scotland", () => {
    expect(placeSearch("Scotland").sourceName).toBe(
      "public-contracts-scotland",
    );
    expect(placeSearch("Wales").sourceName).toBeUndefined();
  });

  it("keeps an unknown place as typed", () => {
    expect(placeSearch("Zzyzx").terms).toEqual(["Zzyzx"]);
  });
});

it("puts postcodes in regions", () => {
  expect(regionOfPostcode("bn25")).toBe("South East England");
  expect(regionOfPostcode("B1 1AA")).toBe("West Midlands");
  expect(regionOfPostcode("Leeds")).toBeNull();
});

it("alerts by region work on coded notices", () => {
  const rule = {
    enabled: true,
    keywords: [],
    cpv_codes: [],
    buyers: [],
    stages: [],
    regions: ["West Midlands"],
  };
  const match = (region: string) =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    matchesRule({ title: "Roof", region } as any, rule as any);
  expect(match("UKG31")).toBe(true);
  expect(match("UKM82")).toBe(false);
  expect(match("UK")).toBe(true);
});

describe("a town or county search", () => {
  /** Would a search for `typed` find a tender stored with `region`? */
  const found = (typed: string, region: string) => {
    const { terms, wider } = placeSearch(typed);
    return (
      terms.some((t) => region.toLowerCase().includes(t.toLowerCase())) ||
      (wider ? new RegExp(wider, "i").test(region) : false)
    );
  };

  it.each([
    ["Leeds", "UKE"],
    ["Leeds", "UKC, UKE, UKF"],
    ["Leeds", "UK"],
    ["Leeds", "England"],
    ["Leeds", "West Yorkshire"],
    ["Leeds", "Yorkshire and the Humber"],
    ["kent", "Kent"],
    ["Kent", "South East (England)"],
  ])("%s finds work across %s", (typed, region) => {
    expect(found(typed, region)).toBe(true);
  });

  it.each([
    ["Leeds", "UKE3"],
    ["Leeds", "UKD, UKF"],
    ["Devon", "Swindon, South West England"],
    ["L2", "UKL22"],
  ])("%s doesn't find %s", (typed, region) => {
    expect(found(typed, region)).toBe(false);
  });

  it("finds a postcode's region", () => {
    expect(found("L2", "UKD72")).toBe(true);
  });
});
