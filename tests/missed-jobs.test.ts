import { describe, expect, it } from "vitest";
import { describesRoofWork } from "@/lib/focus";
import { normalizeOcdsRelease } from "@/lib/procurement/normalizers/ocds";

describe("roofing filed under a wider code", () => {
  const finds = (code: string, description: string) =>
    describesRoofWork({ cpv_codes: [code], description });

  it("counts when the description says roof work", () => {
    const blocks =
      "Remove and replace pitched roof coverings to three blocks of flats";
    expect(finds("45260000", blocks)).toBe(true);
    expect(finds("45260000", "building fabric and roofing repairs")).toBe(true);
    expect(finds("45450000", "Replacement of the existing roof")).toBe(true);
  });

  it("leaves out other work under those codes", () => {
    expect(finds("45260000", "Asbestos removal framework")).toBe(false);
    expect(finds("45450000", "Repair of the rooftop plant")).toBe(false);
    expect(finds("45310000", "Roof repairs before solar panels")).toBe(false);
  });
});

describe("reading a Find a Tender notice", () => {
  const read = (tender: Record<string, unknown>) =>
    normalizeOcdsRelease(
      {
        id: "1-2026",
        tag: ["tender"],
        tender: { status: "active", ...tender },
      },
      "find-tender",
    );
  const apply = "2026-12-16T12:00:00Z";
  const price = "2027-01-19T12:00:00Z";

  it("takes the day to apply by when no other is given", () => {
    expect(read({ expressionOfInterestDeadline: apply }).deadlineAt).toBe(
      apply,
    );
    expect(
      read({
        expressionOfInterestDeadline: apply,
        tenderPeriod: { endDate: price },
      }).deadlineAt,
    ).toBe(price);
  });

  it("takes the value with VAT only when it is the only one", () => {
    expect(read({ value: { amountGross: 120 } }).valueAmount).toBe(120);
    expect(read({ value: { amountGross: 120, amount: 100 } }).valueAmount).toBe(
      100,
    );
    expect(
      read({ lots: [{ value: { amountGross: 60 } }] }).lots?.[0].valueAmount,
    ).toBe(60);
  });
});
