import { describe, expect, it } from "vitest";
import { normalizeOcdsRelease } from "@/lib/procurement/normalizers/ocds";
import { focusNote } from "@/lib/focus";

const release = (items: unknown[], address: unknown = { region: "UKI32" }) => ({
  id: "1",
  ocid: "ocds-1",
  tag: ["tender"],
  buyer: { id: "b", name: "Buyer" },
  parties: [{ id: "b", name: "Buyer", roles: ["buyer"], address }],
  tender: { id: "t", title: "Planned works", status: "active", items },
});
const read = (items: unknown[], address?: unknown) =>
  normalizeOcdsRelease(release(items, address), "find-tender");
const at = (...deliveryAddresses: unknown[]) => [
  { id: "1", deliveryAddresses },
];

describe("codes", () => {
  it("reads the ones listed only on items, past the tenth", () => {
    const additionalClassifications = [
      ...Array.from({ length: 12 }, (_, i) => ({
        scheme: "CPV",
        id: `451${10000 + i}`,
      })),
      { scheme: "CPV", id: "45261000" },
    ];
    expect(read([{ id: "1", additionalClassifications }]).cpvCodes).toContain(
      "45261000",
    );
  });
});

describe("where the work is", () => {
  it("prefers the delivery place to the buyer's office", () => {
    const o = read(
      at({ region: "UKG31" }, { region: "UKG32" }, { region: "UK" }),
    );
    expect(o.region).toBe("UKG31, UKG32");
    expect(o.buyerRegion).toBe("UKI32");
  });
  it("uses the buyer's office when delivery is just the UK", () => {
    expect(read(at({ region: "UK" })).region).toBe("UKI32");
  });
  it("reads names and postcodes, and skips places abroad", () => {
    expect(read(at({ region: "South West" })).region).toBe(
      "South West England",
    );
    expect(read(at({ postalCode: "bn25" })).region).toBe("South East England");
    expect(read(at({ region: "FR101" })).region).toBe("UKI32");
  });
  it("adds the region to a buyer's town", () => {
    expect(
      read([], { locality: "Swindon", postalCode: "SN1 2JH" }).region,
    ).toBe("Swindon, South West England");
  });
});

it("says why a tender is on the roofing list", () => {
  expect(focusNote({ title: "Roof repairs" })).toBeNull();
  expect(
    focusNote({ title: "Planned works", lot_titles: "Windows | Roofing" }),
  ).toBe("Roofing is one part");
  expect(focusNote({ title: "Planned works" })).toBe("May include roofing");
});
