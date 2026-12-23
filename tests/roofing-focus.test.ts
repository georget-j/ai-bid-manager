import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, vi } from "vitest";
import { newProfileForm, splitTags } from "@/app/profile/form-state";
import { FOCUS_TENDER_FILTER, FOCUS_TRADE } from "@/lib/focus";
import { mentionsTerm } from "@/lib/procurement/terms";
import { SAMPLE_SETS } from "@/lib/sample-data";
import { selectedTrades } from "@/lib/trades";

// The sample list is read here, never loaded into a database.
vi.mock("@/lib/documents", () => ({}));

/** Applies the filter the way the database does. */
function isRoofing(title: string, cpvCodes: string[] = []): boolean {
  const { cpvPrefixes, titleTerms } = FOCUS_TENDER_FILTER;
  return (
    cpvCodes.some((c) => cpvPrefixes.some((p) => c.startsWith(p))) ||
    titleTerms.some((t) => mentionsTerm(title, t))
  );
}

describe("roofing focus", () => {
  it("finds roofing work by code or by title", () => {
    expect(isRoofing("Planned works 2027", ["45261210"])).toBe(true);
    expect(isRoofing("Flat roof replacement at a school")).toBe(true);
    expect(isRoofing("Reroofing programme", ["45000000"])).toBe(true);
    expect(isRoofing("Gutter and guttering repairs")).toBe(true);
  });

  it("leaves out other work", () => {
    expect(isRoofing("Waterproof clothing", ["18000000"])).toBe(false);
    expect(isRoofing("New library building", ["45200000"])).toBe(false);
    expect(isRoofing("Scaffolding hire", ["45262100"])).toBe(false);
    expect(isRoofing("Cloud hosting", ["72000000"])).toBe(false);
  });

  it("starts a new business with roofing picked", () => {
    expect(selectedTrades(splitTags(newProfileForm().cpv_codes))).toEqual([
      FOCUS_TRADE,
    ]);
  });

  it("has a file for every sample document", () => {
    for (const doc of Object.values(SAMPLE_SETS).flat()) {
      const path = join(process.cwd(), "sample-data", doc.fileName);
      expect(existsSync(path), doc.fileName).toBe(true);
    }
  });
});
