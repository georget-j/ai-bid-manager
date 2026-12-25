import { describe, expect, it } from "vitest";
import { fillGaps, findGaps } from "@/lib/answer-gaps";

const DRAFT = `### Who runs it
Our site supervisor is [ADD: name of the supervisor]. They are on site every day.

### Programme
We start on [ADD: date]. We finish on [ADD: date].

| Stage | Dates | Who |
| --- | --- | --- |
| Strip the roof | [ADD: dates] | Four roofers |
| Lay the felt | [ADD: dates] | [ADD: names] |

- Call [ADD: name of the supervisor] with any worry.
- We tidy up daily.`;

const keys = (text: string) => findGaps(text).map((g) => g.key);

describe("finding the gaps in a draft", () => {
  it("asks once for the same thing, and says where each one goes", () => {
    expect(
      findGaps(DRAFT).map(({ label, context }) => [label, context]),
    ).toEqual([
      ["Name of the supervisor", "Our site supervisor is ____."],
      ["Date", "We start on ____."],
      ["Date", "We finish on ____."],
      ["Dates", "Strip the roof, Dates"],
      ["Dates", "Lay the felt, Dates"],
      ["Names", "Lay the felt, Who"],
    ]);
    expect(new Set(keys(DRAFT)).size).toBe(6);
  });

  it("copes with a question as the label, and with none", () => {
    expect(
      findGaps("We allow [ADD: How long? In weeks.] for it."),
    ).toMatchObject([
      { label: "How long? In weeks.", context: "We allow ____ for it." },
    ]);
    expect(findGaps("Nothing to add.")).toEqual([]);
    expect(findGaps("[ADD: ]")).toHaveLength(1);
  });
});

describe("filling them in", () => {
  it("puts each one in its place, everywhere it comes up", () => {
    const [who, start, , strip] = keys(DRAFT);
    const text = fillGaps(DRAFT, {
      [who]: "Sam Reed.",
      [start]: "1 March",
      [strip]: "1 | 2\nMarch",
    });
    expect(text).toContain("Our site supervisor is Sam Reed. They");
    expect(text).toContain("- Call Sam Reed with any worry.");
    expect(text).toContain("We start on 1 March. We finish on [ADD: date].");
    expect(text).toContain("| Strip the roof | 1 / 2 March | Four roofers |");
    expect(findGaps(text)).toHaveLength(3);
  });

  it("changes nothing else, and nothing at all when nothing is typed", () => {
    expect(fillGaps(DRAFT, {})).toBe(DRAFT);
    expect(fillGaps(DRAFT, { [keys(DRAFT)[0]]: "  " })).toBe(DRAFT);
  });

  it("takes out the sentence, list item or empty row it leaves out", () => {
    const text = fillGaps(
      DRAFT,
      Object.fromEntries(keys(DRAFT).map((k) => [k, null])),
    );
    expect(text).toBe(`### Who runs it
They are on site every day.

### Programme

| Stage | Dates | Who |
| --- | --- | --- |
| Strip the roof |  | Four roofers |

- We tidy up daily.`);
  });

  it("takes out a table with nothing left in it, and its heading", () => {
    const text = `We keep to the plan.\n\n### Dates\n\n| Stage | When |\n| --- | --- |\n| Strip | [ADD: when] |`;
    expect(fillGaps(text, { [keys(text)[0]]: null })).toBe(
      "We keep to the plan.",
    );
  });

  it("keeps a dollar sign and a list mark as they are", () => {
    const text = "- Ours is [ADD: cost each]. We check it.";
    const [k] = keys(text);
    expect(fillGaps(text, { [k]: "$& £5" })).toBe(
      "- Ours is $& £5. We check it.",
    );
    expect(fillGaps(text, { [k]: null })).toBe("- We check it.");
  });
});
