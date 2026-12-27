/**
 * The supplier pack: only what a firm ticks goes in, nothing it hasn't filled in
 * shows as a gap, and its branding stays readable in any colour.
 */

import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import {
  brandTheme,
  contrast,
  dominantColour,
  fitLogo,
  readPng,
} from "@/lib/brand";
import { generateResponseDocx } from "@/lib/export-response-docx";
import { PROFILE_CHUNK_ID } from "@/lib/profile-facts";
import type { OrganisationProfileRow } from "@/lib/procurement/types";
import { buildChecklist } from "@/lib/supplier-pack/checklist";
import {
  generatePackDocx,
  generatePolicyDocx,
  writtenPolicies,
} from "@/lib/supplier-pack/export";
import { firmSafetyBody } from "@/lib/safety-body";
import { firmChunk } from "@/lib/supplier-pack/facts";
import {
  missingPractices,
  POLICIES,
  practicesOf,
} from "@/lib/supplier-pack/policies";
import { EMPTY_PACK, type SupplierPack } from "@/lib/supplier-pack/types";

const NOW = new Date("2026-12-23T10:00:00Z");
const PNG = new Uint8Array(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  ),
);

const PROFILE = {
  name: "Hartwell Flat Roofing Ltd",
  company_number: "01234567",
  registered_address: { line1: "1 Mill Lane", postcode: "PR1 1AA" },
  services: ["Flat roofing"],
  regions: [],
  accreditations: ["CHAS"],
  certifications: [],
  insurance: {
    public_liability: { amount: 5_000_000, expires_at: "2027-08-31" },
    employers_liability: { amount: 10_000_000, expires_at: "2026-01-31" },
  },
} as unknown as OrganisationProfileRow;

const SAFETY = POLICIES[0];
const PACK: SupplierPack = {
  ...EMPTY_PACK,
  responsible_person: "Dan Hartwell",
  responsible_role: "Director",
  practices: ["hs-ra", "hs-edge"],
  past_jobs: [
    {
      work: "Re-roofed 12 flats",
      client: "Ribble Vale Homes",
      value: "£48,000",
      contact_name: "Janet Ellis",
    },
  ],
};

async function parts(file: ArrayBuffer) {
  const zip = await JSZip.loadAsync(file);
  const xml = await zip.file("word/document.xml")!.async("string");
  return {
    xml,
    text: xml.replace(/<[^>]+>/g, " ").replace(/&apos;/g, "'"),
    media: Object.keys(zip.files).filter((f) => f.startsWith("word/media/")),
  };
}

describe("policies", () => {
  it("has ids that are never reused", () => {
    const ids = POLICIES.flatMap((p) => practicesOf(p).map((x) => x.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("says only what the firm ticked", async () => {
    const { text } = await parts(
      await generatePolicyDocx(SAFETY, {
        profile: PROFILE,
        pack: PACK,
        theme: brandTheme(null),
        now: NOW,
      }),
    );
    const [ticked, unticked] = [true, false].map((want) =>
      practicesOf(SAFETY).filter((p) => PACK.practices.includes(p.id) === want),
    );
    for (const p of ticked) expect(text).toContain(p.text);
    for (const p of unticked) expect(text).not.toContain(p.text);
    // A group with nothing ticked doesn't leave its heading behind.
    expect(text).not.toContain("If something goes wrong");
    expect(text).toContain("Dan Hartwell, Director");
  });

  it("isn't written without a tick, a signatory, or when the firm has its own", () => {
    const ids = (pack: Partial<SupplierPack>) =>
      writtenPolicies({ ...PACK, ...pack }).map((p) => p.id);
    expect(ids({})).toEqual(["health-safety"]);
    expect(ids({ responsible_role: null })).toEqual([]);
    expect(ids({ own_policies: ["health-safety"] })).toEqual([]);
  });

  it("points out what buyers expect", () => {
    const missing = missingPractices(SAFETY, PACK.practices).map((p) => p.id);
    expect(missing).toContain("hs-fragile");
    expect(missing).not.toContain("hs-edge");
    expect(missing).not.toContain("hs-ladders");
  });
});

describe("who accidents are reported to", () => {
  const GB = "the Health and Safety Executive";
  const NI = `${GB} for Northern Ireland`;
  const pack = {
    ...PACK,
    practices: ["hs-record"],
    reportable_accidents: 0,
  };
  const at = (regions: string[], postcode = "PR1 1AA") => ({
    ...PROFILE,
    regions,
    registered_address: { line1: "1 Mill Lane", postcode },
  });

  it("follows where the firm works, then its address", () => {
    expect(firmSafetyBody(at(["Northern Ireland"]))).toBe(NI);
    expect(firmSafetyBody(at(["Scotland"], "BT1 1AA"))).toBe(GB);
    expect(firmSafetyBody(at([], "BT1 1AA"))).toBe(NI);
    expect(firmSafetyBody(at([]))).toBe(GB);
    expect(firmSafetyBody(null)).toBe(GB);
    expect(firmSafetyBody(at(["Northern Ireland", "Scotland"]))).toBe(
      `${GB}, or the one for Northern Ireland`,
    );
  });

  it("is named in the policy, the pack and the facts for drafts", async () => {
    const profile = at(["Northern Ireland"]);
    const { text } = await parts(
      await generatePackDocx({
        profile,
        pack,
        theme: brandTheme(null),
        now: NOW,
      }),
    );
    expect(text).toContain(`report the serious ones to ${NI} as the law`);
    expect(text).toContain(`Accidents reported to ${NI}, last three years`);
    expect(firmChunk(profile, pack)?.content).toContain(NI);
  });
});

describe("the pack", () => {
  const make = (pack = PACK, theme = brandTheme(null)) =>
    generatePackDocx({ profile: PROFILE, pack, theme, now: NOW }).then(parts);

  it("leaves out what isn't filled in, and cover that has run out", async () => {
    const { text } = await make();
    expect(text).toContain("£5,000,000");
    expect(text).not.toContain("£10,000,000");
    expect(text).toContain("Ribble Vale Homes");
    expect(text).not.toContain("Safety record");
    expect(text).not.toMatch(/undefined|null|NaN|\[ADD/);
  });

  it("doesn't hide a safety notice", async () => {
    const { text } = await make({
      ...PACK,
      reportable_accidents: 0,
      enforcement_action: true,
    });
    expect(text).toContain("Details on request");
  });

  it("carries the logo and colour, and so does a tender response", async () => {
    const theme = brandTheme("#0b6e4f", readPng(PNG));
    const pack = await make(PACK, theme);
    const response = await parts(
      await generateResponseDocx(
        { title: "Re-roof", buyer_name: "A Council" },
        PROFILE.name,
        [],
        null,
        true,
        [],
        theme,
      ),
    );
    for (const file of [pack, response]) {
      expect(file.media.length).toBeGreaterThan(0);
      expect(file.xml).toContain("0B6E4F");
      expect(file.xml).not.toContain('w:fill="16243A"');
    }
  });
});

describe("branding", () => {
  it.each(["#ffff00", "#ffffff", "#000000", "#ff7a00", "#7f7f7f", "#00b4d8"])(
    "keeps text readable on %s",
    (colour) => {
      const t = brandTheme(colour);
      expect(contrast(t.onPanel, t.panel)).toBeGreaterThanOrEqual(3.9);
      expect(contrast(t.onPanelSoft, t.panel)).toBeGreaterThanOrEqual(3.9);
      expect(contrast(t.accent, "FFFFFF")).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.panel, "FFFFFF")).toBeGreaterThan(1);
    },
  );

  it("finds a logo's colour, but not in a black and white one", () => {
    const pixels = (...rgb: number[][]) =>
      new Uint8ClampedArray(rgb.flatMap((c) => [...c, 255]));
    expect(
      dominantColour(pixels([255, 255, 255], [200, 30, 30], [20, 20, 20])),
    ).toBe("#c81e1e");
    expect(dominantColour(pixels([255, 255, 255], [0, 0, 0]))).toBeNull();
  });

  it("only accepts a PNG, and never stretches it", () => {
    expect(readPng(PNG)).toMatchObject({ width: 1, height: 1 });
    expect(readPng(new Uint8Array(40))).toBeNull();
    expect(fitLogo({ width: 400, height: 100 }, 200, 90)).toEqual({
      width: 200,
      height: 50,
    });
  });
});

describe("the checklist", () => {
  const statuses = (
    profile: OrganisationProfileRow | null,
    pack: SupplierPack,
  ) =>
    Object.fromEntries(
      buildChecklist(profile, pack, NOW).map((i) => [i.id, i.status]),
    );

  it("starts empty for a new firm", () => {
    expect(new Set(Object.values(statuses(null, EMPTY_PACK)))).toEqual(
      new Set(["todo"]),
    );
  });

  it("spots what is ready, short or expired", () => {
    expect(statuses(PROFILE, PACK)).toEqual({
      details: "ready",
      public_liability: "ready",
      employers_liability: "todo",
      "safety-scheme": "ready",
      jobs: "check",
      "safety-record": "todo",
      policies: "check",
    });
  });

  it("doesn't ask a sole trader for a company number", () => {
    const soleTrader = {
      ...PROFILE,
      company_number: null,
      legal_form: "sole-trader",
    };
    expect(statuses(soleTrader, PACK).details).toBe("ready");
  });
});

describe("drafting answers", () => {
  it("can quote the pack, but not a client's contact", () => {
    const chunk = firmChunk(PROFILE, PACK)!;
    expect(chunk.id).toBe(PROFILE_CHUNK_ID);
    expect(chunk.content).toContain("Ribble Vale Homes");
    expect(chunk.content).toContain("risk assessment and method statement");
    expect(chunk.content).not.toContain("Janet Ellis");
    expect(firmChunk(null, PACK)).toBeNull();
  });
});
