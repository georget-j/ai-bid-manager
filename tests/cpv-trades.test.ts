import { describe, it, expect } from "vitest";
import {
  compareCpv,
  cpvPrefix,
  cpvSearchPrefixes,
  matchCpvCodes,
} from "@/lib/procurement/cpv";
import {
  TRADES,
  selectedTrades,
  toggleTrade,
  tradeSearchPrefix,
} from "@/lib/trades";

describe("CPV hierarchy", () => {
  it("reduces a code to its meaningful digits", () => {
    expect(cpvPrefix("45262100-2")).toBe("452621");
    expect(cpvPrefix("45000000")).toBe("45");
    expect(cpvPrefix("90000000")).toBe("90"); // keeps the division's own zero
    expect(cpvPrefix("n/a")).toBe("");
  });

  it("matches the same and more specific work", () => {
    expect(compareCpv("45262100", "45262100")).toBe("within");
    expect(compareCpv("45262120", "45262100")).toBe("within");
  });

  it("recognises a wider category but not a whole division", () => {
    expect(compareCpv("45260000", "45262100")).toBe("broader");
    expect(compareCpv("45000000", "45262100")).toBeNull();
  });

  it("does not match sibling trades", () => {
    expect(compareCpv("45261000", "45262100")).toBeNull();
  });

  it("splits notice codes by relation and ignores blanks", () => {
    expect(
      matchCpvCodes(["45262120", "45260000", "72000000", ""], ["45262100"]),
    ).toEqual({ within: ["45262120"], broader: ["45260000"] });
    expect(matchCpvCodes(["45262120"], [""])).toEqual({
      within: [],
      broader: [],
    });
  });

  it("searches for exactly what the comparison would match", () => {
    const prefixes = cpvSearchPrefixes(["45262100"]);
    const found = (code: string) => prefixes.some((p) => code.startsWith(p));
    for (const code of [
      "45262100",
      "45262120",
      "45262000",
      "45260000",
      "45200000",
      "45000000",
      "45261000",
      "72000000",
    ]) {
      expect(found(code), code).toBe(compareCpv(code, "45262100") !== null);
    }
  });
});

describe("trades", () => {
  const empty = { cpv_codes: [], services: [], keywords: [] };

  it("gives every trade a main code no other trade uses", () => {
    const mains = TRADES.map(tradeSearchPrefix);
    expect(new Set(mains).size).toBe(TRADES.length);
    for (const t of TRADES) {
      expect(selectedTrades([t.cpvCodes[0]])).toEqual([t]);
      for (const c of t.cpvCodes) expect(c).toMatch(/^\d{8}$/);
    }
  });

  it("round-trips: adding then removing a trade restores the fields", () => {
    for (const t of TRADES) {
      const added = toggleTrade(empty, t.id);
      expect(selectedTrades(added.cpv_codes)).toEqual([t]);
      expect(toggleTrade(added, t.id)).toEqual(empty);
    }
  });

  it("keeps what the user typed and what another trade still needs", () => {
    const start = {
      cpv_codes: ["72000000"],
      services: ["Scaffolding"],
      keywords: ["heritage"],
    };
    const both = toggleTrade(toggleTrade(start, "scaffolding"), "roofing");
    expect(both.services.filter((s) => s === "Scaffolding")).toHaveLength(1);
    const roofOnly = toggleTrade(both, "scaffolding");
    expect(roofOnly.cpv_codes).toEqual(["72000000", "45261000"]);
    expect(roofOnly.keywords).toContain("heritage");
  });
});
