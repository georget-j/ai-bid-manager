/**
 * Faults found when the tool was tried as four roofing firms: internal notes in
 * the file for the buyer, pages read as words, later Excel sheets skipped, one
 * person's answer wiping another's, and bids out of order.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import * as XLSX from "xlsx";

vi.mock("@/lib/embeddings", () => ({ generateEmbeddingsBatch: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({ requireAuth: async () => null }));
vi.mock("@/lib/billing", () => ({ requirePlan: async () => null }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: async () => null }));
vi.mock("@/lib/org", () => ({ getRequestOrgId: async () => "org-1" }));
vi.mock("@/lib/procurement/data", () => ({
  getOrgProfile: async () => ({ name: "Harbour Roofing Ltd", insurance: null }),
}));
vi.mock("@/lib/supplier-pack/data", async () => {
  const { brandTheme } = await import("@/lib/brand");
  return { getDocTheme: async () => brandTheme("#0B6E4F") };
});

/** One row of the table, and what the last write asked for. */
const db = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
}));
vi.mock("@/lib/supabase", () => ({
  getServiceSupabase: () => ({
    from: () => {
      let change: Record<string, unknown> | null = null;
      const filters: Array<[string, unknown]> = [];
      const query = {
        select: () => query,
        update: (values: Record<string, unknown>) => {
          change = values;
          return query;
        },
        eq: (column: string, value: unknown) => {
          filters.push([column, value]);
          return query;
        },
        maybeSingle: async () => {
          const row = db.row;
          if (!row || filters.some(([c, v]) => c in row && row[c] !== v)) {
            return { data: null, error: null };
          }
          if (change) Object.assign(row, change);
          return { data: { ...row }, error: null };
        },
      };
      return query;
    },
  }),
}));

import { PATCH } from "@/app/api/opportunities/[id]/questions/[qid]/route";
import { POST as exportForm } from "@/app/api/export/rfp-batch/route";
import {
  byImportance,
  cleanLimits,
  lengthNote,
  limitPassages,
  limitText,
  withLimits,
} from "@/lib/answer-limits";
import { parseInline } from "@/lib/answer-format";
import { byDeadline } from "@/lib/dates";
import { generateEmbeddingsBatch } from "@/lib/embeddings";
import { extract as extractXlsx } from "@/lib/extractors/xlsx";
import { buildUserPrompt } from "@/lib/prompts";
import { missingBasics } from "@/lib/setup-flow";
import { tenderContextFor } from "@/lib/tender-context";

const json = (body: unknown) =>
  new Request("http://x", {
    method: "POST",
    body: JSON.stringify(body),
  }) as never;

async function wordText(res: Response): Promise<string> {
  const zip = await JSZip.loadAsync(await res.arrayBuffer());
  const xml = await zip.file("word/document.xml")!.async("string");
  return xml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
}

describe("the Word file for an uploaded form", () => {
  const item = {
    section: "Experience",
    question: "Describe two similar jobs.",
    question_class: "question",
    answer: "We re-roofed Moor Lane Academy.",
    to_add: ["Name the architect"],
    weighting: "20%",
  };
  const skipped = { ...item, question: "Who casts the lead?", answer: "" };

  it("sends the buyer only the answers, under the firm's name", async () => {
    const res = await exportForm(
      json({ title: "Church form", forBuyer: true, items: [item, skipped] }),
    );
    expect(res.status).toBe(200);
    const text = await wordText(res);
    expect(text).toContain("Harbour Roofing Ltd");
    expect(text).toContain("We re-roofed Moor Lane Academy.");
    for (const note of [
      "Name the architect",
      "You need to add",
      "Worth",
      "Working copy",
      "Who casts the lead?",
      "Confidence",
      "RFP",
    ]) {
      expect(text).not.toContain(note);
    }
  });

  it("won't make the buyer's file while an answer has a gap", async () => {
    const gap = { ...item, answer: "The architect was [ADD: name]." };
    const send = (forBuyer: boolean) =>
      exportForm(json({ title: "Form", forBuyer, items: [gap] }));
    expect((await send(true)).status).toBe(409);
    expect(await wordText(await send(false))).toContain("Name the architect");
  });
});

describe("answer limits", () => {
  it("keeps words, pages and characters apart", () => {
    expect(limitText({ page_limit: 2 })).toBe("2 pages");
    expect(limitText({ page_limit: 1 })).toBe("1 page");
    expect(limitText({ word_limit: 2000 })).toBe("2,000 words");
    expect(limitText({})).toBeNull();
    expect(withLimits("Q", { page_limit: 2 })).toContain("about 900 words");
    expect(withLimits("Q", { word_limit: 500 })).toBe("Q (Limit: 500 words)");
    // A "limit" of two words is a page count that was misread.
    expect(cleanLimits({ word_limit: 2 }).word_limit).toBeNull();
  });

  it("says when an answer is too long", () => {
    const words = (n: number) => "roof ".repeat(n).trim();
    expect(lengthNote(words(800), { page_limit: 2 }).over).toBe(false);
    expect(lengthNote(words(1000), { page_limit: 2 }).over).toBe(true);
    expect(lengthNote(words(11), { word_limit: 10 }).over).toBe(true);
    expect(lengthNote(words(30), { char_limit: 100 }).over).toBe(true);
  });

  it("puts must-haves first, then the most marks", () => {
    const q = (is_mandatory: boolean, weighting: string | null) => ({
      is_mandatory,
      weighting,
      priority: "medium",
    });
    const sorted = [q(false, "5%"), q(false, "12.6%"), q(true, null)].sort(
      byImportance,
    );
    expect(sorted.map((s) => s.weighting)).toEqual([null, "12.6%", "5%"]);
  });

  it("finds the scoring table to read beside the questions", () => {
    const table =
      "Question Weighting Page limit\nA Methodology 15% Maximum 2 sides of A4";
    const padding = "The roof is flat. ".repeat(400);
    const found = limitPassages(padding + table + padding);
    expect(found).toContain(table);
    expect(found.length).toBeLessThan(2_000);
    expect(limitPassages(padding)).toBe("");
  });
});

describe("the buyer's documents in a draft", () => {
  const embed = vi.mocked(generateEmbeddingsBatch);
  const long = Array.from(
    { length: 60 },
    (_, i) => `Clause ${i}. ${"General terms of contract apply. ".repeat(12)}`,
  );
  long[40] = "Hot works: a permit is needed for every torch-on operation.";
  const pack = [{ title: "ITT.pdf", text: long.join("\n\n") }];

  it("uses a short pack whole", async () => {
    const about = await tenderContextFor(
      [{ title: "ITT", text: "Site open from 26 July." }],
      ["Programme?"],
    );
    expect(about("Programme?")).toContain("26 July");
    expect(embed).not.toHaveBeenCalled();
  });

  it("falls back to matching words when meaning can't be compared", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    embed.mockRejectedValue(new Error("down"));
    const q = "How will you manage hot works?";
    const text = (await tenderContextFor(pack, [q]))(q);
    expect(text).toContain("permit is needed");
    expect(text.length).toBeLessThan(pack[0].text.length);
  });

  it("is kept apart from the firm's own facts in the prompt", () => {
    const prompt = buildUserPrompt("Q", [], undefined, undefined, "26 July");
    expect(prompt).toMatch(/not about the business[\s\S]*26 July/);
    expect(buildUserPrompt("Q", [])).not.toContain("About the job");
  });
});

it("reads every sheet of an Excel file", async () => {
  const book = XLSX.utils.book_new();
  const add = (name: string, rows: string[][]) =>
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
  add("Notes", [["Pricing schedule"], ["Fill in", "every sheet"]]);
  add("Roof", [
    ["Item", "Qty"],
    ["Strip felt", "640"],
  ]);
  const file = XLSX.write(book, { type: "buffer", bookType: "xlsx" });
  const { text } = await extractXlsx(file, "prices.xlsx");
  expect(text).toContain("Sheet: Notes\nPricing schedule\nFill in | every");
  expect(text).toContain("Sheet: Roof\nItem: Strip felt  Qty: 640");
});

describe("two people on one answer", () => {
  const params = { params: Promise.resolve({ id: "opp", qid: "q1" }) };
  const save = (ai_draft: string, expected_updated_at?: string) =>
    PATCH(json({ ai_draft, expected_updated_at }), params);

  beforeEach(() => {
    db.row = { id: "q1", ai_draft: "First", updated_at: "10:00" };
  });

  it("stops the second save and hands back the first person's answer", async () => {
    expect((await save("Ann's", "10:00")).status).toBe(200);
    const second = await save("Bob's", "10:00");
    expect(second.status).toBe(409);
    expect((await second.json()).conflict.ai_draft).toBe("Ann's");
    expect(db.row?.ai_draft).toBe("Ann's");
  });

  it("still says not found when the question has gone", async () => {
    db.row = null;
    expect((await save("x", "10:00")).status).toBe(404);
  });
});

it("lists the soonest deadline first, then none, then passed", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  const dates = ["2026-12-01", null, "2027-02-01", "2026-12-29", "2026-12-20"];
  expect([...dates].sort((a, b) => byDeadline(a, b, now))).toEqual([
    "2026-12-29",
    "2027-02-01",
    null,
    "2026-12-20",
    "2026-12-01",
  ]);
});

it("asks only a company for its company number", () => {
  const profile = {
    cpv_codes: [],
    services: [],
    keywords: [],
    sectors: [],
    regions: [],
    certifications: [],
    accreditations: [],
    min_contract_value: null,
    max_contract_value: null,
    company_size_band: null,
    annual_turnover: null,
    delivery_models: [],
    insurance: null,
    grant_themes: [],
  };
  const asks = (legal_form: string | null) =>
    missingBasics({ ...profile, legal_form }).includes("Company number");
  expect([asks("sole-trader"), asks(null), asks("company")]).toEqual([
    false,
    false,
    true,
  ]);
});

it("keeps a listed-building grade inside bold text", () => {
  expect(
    parseInline("**Old Tolbooth (Grade II* listed)** and **Grade II***"),
  ).toEqual([
    { text: "Old Tolbooth (Grade II* listed)", style: "bold" },
    { text: " and ", style: "plain" },
    { text: "Grade II*", style: "bold" },
  ]);
});
