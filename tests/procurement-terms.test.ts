import { describe, it, expect } from "vitest";
import {
  mentionsTerm,
  titleSearchTerms,
  titleTermFilter,
} from "@/lib/procurement/terms";

describe("matching a business's words", () => {
  it("matches from the start of a word only", () => {
    for (const text of ["Roof renewal", "Re-roofing works", "school roofs"]) {
      expect(mentionsTerm(text, "roof"), text).toBe(true);
    }
    expect(mentionsTerm("Waterproof coating", "roof")).toBe(false);
    expect(mentionsTerm("mitigates risk", "gates")).toBe(false);
  });

  it("treats terms as text, not patterns", () => {
    expect(mentionsTerm("C++ (support)", "c++ (support)")).toBe(true);
    expect(mentionsTerm("anything", ".*")).toBe(false);
    expect(mentionsTerm("anything", " ")).toBe(false);
  });

  it("keeps distinct, meaningful search terms", () => {
    expect(titleSearchTerms(["Roof", "roof ", "IT", ""])).toEqual(["roof"]);
  });

  it("escapes terms for the database filter", () => {
    expect(titleTermFilter("roof")).toBe('title.imatch."\\\\mroof"');
    expect(titleTermFilter('a"b')).toBe('title.imatch."\\\\ma\\"b"');
  });
});
