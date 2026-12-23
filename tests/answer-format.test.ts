import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { countWords, parseAnswer } from "@/lib/answer-format";
import { generateResponseDocx } from "@/lib/export-response-docx";
import { coverFacts } from "@/lib/profile-facts";
import { PRESET_SOURCE } from "@/lib/response-preset";

const ANSWER = `### We close it every day

Tom checks the **forecast** first. [ADD: start date]

- Strip
- Cover

> "They were lovely." Janet Ellis, scheme manager

| Risk | Owner |
| --- | --- |
| Rain | Tom |`;

describe("parseAnswer", () => {
  it("finds each kind of block", () => {
    expect(parseAnswer(ANSWER).map((b) => b.type)).toEqual([
      "heading",
      "paragraph",
      "list",
      "quote",
      "table",
    ]);
  });

  it("marks bold words and gaps", () => {
    const [, paragraph] = parseAnswer(ANSWER);
    expect(paragraph).toMatchObject({
      content: [
        { style: "plain" },
        { text: "forecast", style: "bold" },
        { style: "plain" },
        { text: "[ADD: start date]", style: "gap" },
      ],
    });
  });

  it("doesn't count layout marks as words", () => {
    expect(countWords("### One two\n\n- **three**\n\n| a |\n| --- |")).toBe(4);
  });
});

describe("the Word file", () => {
  const question = (
    question_text: string,
    section_ref: string,
    extra: object = {},
  ) => ({
    id: section_ref,
    question_text,
    section_ref,
    question_class: "question" as const,
    ai_draft: ANSWER,
    confidence_level: "high" as const,
    answer_status: "approved" as const,
    word_limit: null,
    sort_order: 1,
    ...extra,
  });

  it("lays the answer out instead of printing its marks", async () => {
    const sections = ["Approach", "Team", "Safety", "Quality"];
    const file = await generateResponseDocx(
      { id: "x", title: "Re-roof", buyer_name: "A Council" } as never,
      "Hartwell Roofing",
      [
        ...sections.map((s) =>
          question("Our heading text", s, { source_document: PRESET_SOURCE }),
        ),
        question("The buyer's own question", "Price"),
      ],
      null,
      true,
      [{ label: "Trading since", value: "2009" }],
    );
    const zip = await JSZip.loadAsync(file);
    expect(Object.values(zip.files).some((f) => f.dir)).toBe(false);

    const xml = await zip.file("word/document.xml")!.async("string");
    const text = xml.replace(/<[^>]+>/g, " ");
    expect(text).not.toMatch(/###|\*\*|---|\| /);
    expect(text).toContain("Trading since");
    expect(text).toContain("The buyer's own question".replace("'", "&apos;"));
    expect(text).not.toContain("Our heading text");

    const ids = [...xml.matchAll(/<w:bookmarkStart[^>]*w:id="(\d+)"/g)].map(
      (m) => m[1],
    );
    expect(ids).toHaveLength(5);
    expect(new Set(ids).size).toBe(5);
    // Every line height says how it is measured, or viewers overlap the lines.
    for (const [tag] of xml.matchAll(/<w:spacing [^>]*w:line=[^>]*>/g)) {
      expect(tag).toContain('w:lineRule="auto"');
    }
  });
});

describe("coverFacts", () => {
  const cover = (expires_at: string) =>
    coverFacts(
      {
        year_established: 2009,
        employee_count: 1,
        insurance: { public_liability: { amount: 5000000, expires_at } },
      } as never,
      new Date("2026-12-23"),
    ).map((f) => f.label);

  it("leaves out expired cover and a team of one", () => {
    expect(cover("2027-01-01")).toEqual([
      "Trading since",
      "Public liability cover",
    ]);
    expect(cover("2026-01-01")).toEqual(["Trading since"]);
  });
});
