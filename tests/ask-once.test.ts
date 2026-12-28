/** A must-have the firm has, and a thing asked for in two files, is asked for once. */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase-service", () => ({ getServiceSupabase: vi.fn() }));
const { parse } = vi.hoisted(() => ({ parse: vi.fn() }));
vi.mock("@/lib/openai", () => ({
  openai: { chat: { completions: { parse } } },
  CHAT_MODEL: "test",
}));

import {
  applyTidy,
  mergeRepeats,
  tidyQuestions,
  type Tidy,
} from "@/lib/merge-requirements";
import {
  checkMustHaves,
  requirementStatement,
  type MustHave,
} from "@/lib/must-haves";
import { confirmedFacts, planReplies } from "@/lib/must-haves-store";
import {
  planQuestions,
  type QuestionFields,
} from "@/lib/opportunity-questions";

const must = (over: Partial<MustHave>): MustHave => ({
  kind: "public_liability",
  amount: 5_000_000,
  names: [],
  or_equivalent: false,
  can_get_later: false,
  label: "Public liability",
  ...over,
});
const row = (over: object) => ({
  id: "a",
  question_text: "Contractors must hold £5 million public liability insurance.",
  question_class: "requirement",
  ai_draft: null as string | null,
  answer_status: "unanswered",
  updated_at: "2026-12-25T00:00:00Z",
  must_haves: [must({})],
  must_answers: null as Record<string, "yes" | "no"> | null,
  ...over,
});
const plan = (rows: ReturnType<typeof row>[]) =>
  planReplies(
    rows,
    checkMustHaves(rows, null, { today: "2026-12-25", deadline: null })!,
  );
const YES = { "public_liability|5000000": "yes" as const };
const SAID = "We hold public liability cover of at least £5 million.";

describe("a must-have the firm has", () => {
  it("is answered and done when the firm says yes, wherever it said so", () => {
    expect(plan([row({})])).toEqual([]);
    expect(plan([row({ must_answers: YES }), row({ id: "b" })])).toMatchObject([
      { id: "a", fields: { ai_draft: SAID, answer_status: "approved" } },
      { id: "b", fields: { ai_draft: SAID, answer_status: "approved" } },
    ]);
  });

  it("is taken back when the firm changes its mind, but never the firm's words", () => {
    const done = { ai_draft: SAID, answer_status: "approved" };
    expect(plan([row(done)])).toMatchObject([
      { fields: { ai_draft: null, answer_status: "unanswered" } },
    ]);
    expect(plan([row({ ...done, ai_draft: "Ours is £6m." })])).toEqual([]);
    expect(
      plan([row({ ai_draft: "Ours is £6m.", must_answers: YES })]),
    ).toEqual([]);
  });

  it("waits while part of what's asked is missing", () => {
    const both = [must({}), must({ kind: "turnover", amount: 500_000 })];
    expect(plan([row({ must_haves: both, must_answers: YES })])).toEqual([]);
  });

  it("is left to write when the buyer wants more than a yes", () => {
    const asks = (question_text: string, must_haves = [must({})]) =>
      requirementStatement({ question_text, must_haves });
    expect(asks("Provide a copy of your insurance certificate.")).toBeNull();
    expect(asks("Hold ISO 9001 or CHAS.", [])).toBeNull();
    expect(
      asks("Bidders must hold CHAS or equivalent.", [
        must({ kind: "accreditation", label: "CHAS or equivalent." }),
      ]),
    ).toBe("We confirm that we meet this requirement: CHAS or equivalent.");
  });

  it("is passed on to the drafts", () => {
    const items = checkMustHaves([row({ must_answers: YES })], null, {
      today: "2026-12-25",
      deadline: null,
    });
    expect(confirmedFacts(items)).toContain("£5 million public liability");
    expect(confirmedFacts(null)).toBe("");
  });
});

const item = (question_text: string, over: Partial<QuestionFields> = {}) =>
  ({
    question_text,
    question_class: "requirement",
    is_mandatory: false,
    priority: "medium",
    source_document: "Notice",
    sort_order: 0,
    must_haves: null,
    ...over,
  }) as QuestionFields;
const merge = (items: QuestionFields[], keep: number, ...covered: number[]) =>
  mergeRepeats(items, [{ keep, covered }]);

describe("the same thing asked for in two files", () => {
  const form = { source_document: "Form" };

  it("is kept once and stays a must-have", () => {
    const items = [
      item("Submit your price.", { is_mandatory: true, priority: "high" }),
      item("Complete the pricing schedule, excluding VAT.", {
        ...form,
        sort_order: 4,
        weighting: "40%",
      }),
      item("Sign the declaration.", { sort_order: 5 }),
    ];
    expect(merge(items, 1, 0)).toMatchObject([
      {
        question_text: "Complete the pricing schedule, excluding VAT.",
        is_mandatory: true,
        priority: "high",
        weighting: "40%",
        sort_order: 0,
      },
      { question_text: "Sign the declaration." },
    ]);
  });

  it("stays apart when a figure would be lost, or it's one file", () => {
    const pair = (a: string, b: string, over = form) =>
      merge([item(a), item(b, over)], 0, 1, 9);
    expect(pair("Hold £10m cover.", "Hold cover of £5m.")).toHaveLength(2);
    expect(pair("Hold £10m cover.", "Hold £10 million.")).toHaveLength(1);
    expect(
      pair("Confirm your cover.", "Confirm cover as in Section 16."),
    ).toHaveLength(1);
    expect(
      merge([item("Price the hall."), item("Price the library.")], 0, 1),
    ).toHaveLength(2);
  });

  it("is merged when the files share a name", () => {
    const file = (id: string) => ({
      source_document: "biddingDocuments",
      source_document_id: id,
    });
    const items = [
      item("Confirm your insurance.", file("a")),
      item("Confirm your insurance cover.", file("b")),
      item("Confirm insurance for the hall.", file("b")),
    ];
    expect(merge(items, 1, 0, 2)).toHaveLength(2);
  });
});

describe("a question asked in several files", () => {
  const question = (text: string, over: Partial<QuestionFields> = {}) =>
    item(text, { question_class: "question", ...over });
  const all = "Give examples of similar work and say who will supervise.";

  it("covers the parts of it asked elsewhere", () => {
    const items = [
      question(all, { weighting: "10%" }),
      question("Give examples of similar work.", {
        source_document: "Criteria",
        weighting: "10% across questions 4 to 7",
      }),
      item("Name the supervisor.", { source_document: "Form" }),
    ];
    expect(merge(items, 0, 1, 2)).toMatchObject([
      { question_text: all, question_class: "question", weighting: "10%" },
    ]);
  });

  it("stays apart when it has its own limit or marks, or needs more than a form", () => {
    const other = (over: Partial<QuestionFields>) =>
      question("Give examples.", { source_document: "Form", ...over });
    const first = question(all, { word_limit: 500, weighting: "10%" });
    expect(merge([first, other({ word_limit: 250 })], 0, 1)).toHaveLength(2);
    expect(merge([first, other({ weighting: "15%" })], 0, 1)).toHaveLength(2);
    expect(merge([item("Send the form."), other({})], 0, 1)).toHaveLength(2);
  });
});

describe("what needs no answer", () => {
  const tidy = (over: Partial<Tidy>): Tidy => ({
    repeats: [],
    instructions: [],
    on_the_job: [],
    ...over,
  });

  it("goes with the buyer's instructions", () => {
    const items = [
      item("Answer all three questions using these headings.", {
        question_class: "question",
        is_mandatory: true,
        weighting: "60%",
      }),
      item("Hold £5m cover.", { must_haves: [must({})] }),
    ];
    expect(applyTidy(items, tidy({ instructions: [0, 1] }))).toMatchObject([
      { question_class: "guidance", is_mandatory: false, weighting: null },
      { question_class: "requirement" },
    ]);
  });

  it("puts rules for the job itself on one line", () => {
    const items = [
      item("Fit white 85 mm cills.", { section_ref: "Windows" }),
      item("Report rotten timber.", { section_ref: "Roof" }),
      item("Submit a method statement for the strip.", { section_ref: "Roof" }),
      item("Hold NFRC membership.", { must_haves: [must({})] }),
      item("How will you strip the roof?", { question_class: "question" }),
    ];
    const left = applyTidy(items, tidy({ on_the_job: [0, 1, 2, 3, 4] }));
    expect(left.map((q) => q.question_class)).toEqual([
      "requirement",
      "requirement",
      "question",
      "guidance",
    ]);
    expect(left[3].question_text).toContain("Windows; Roof");
  });

  it("never drops one that stands for others", () => {
    const items = [
      item("Protect the river."),
      item("Say how you'll protect the river.", { source_document: "Form" }),
    ];
    expect(
      applyTidy(
        items,
        tidy({ repeats: [{ keep: 0, covered: [1] }], on_the_job: [0] }),
      ),
    ).toMatchObject([{ question_text: "Protect the river." }]);
  });

  it("stays in view when the firm has already answered it", () => {
    const plan = (ai_draft: string | null) =>
      planQuestions(
        [
          {
            id: "a",
            question_text: "Use these headings.",
            question_class: "question",
            source_document: "Form",
            sort_order: 0,
            ai_draft,
            answer_status: "drafted",
          },
        ],
        [item("Use these headings.", { question_class: "guidance" })],
      ).update[0].fields.question_class;
    expect(plan("Our approach")).toBe("question");
    expect(plan(null)).toBe("guidance");
  });
});

describe("tidying the list", () => {
  const items = [
    item("Follow the form.", { question_class: "guidance" }),
    item("Complete the pricing schedule."),
    item("Submit your price.", { source_document: "Form" }),
  ];

  it("lines the AI's numbers up with the list, which leaves instructions out", async () => {
    parse.mockResolvedValueOnce({
      choices: [
        {
          message: {
            parsed: {
              repeats: [{ keep: 0, covered: [1, 7] }],
              instructions: [],
              on_the_job: [],
            },
          },
        },
      ],
    });
    expect(await tidyQuestions(items, 20_000)).toMatchObject([
      { question_text: "Follow the form." },
      { question_text: "Complete the pricing schedule." },
    ]);
  });

  it("says it isn't done when there's no time or the AI fails", async () => {
    parse.mockClear();
    expect(await tidyQuestions(items, 5_000)).toBeNull();
    expect(parse).not.toHaveBeenCalled();
    parse.mockRejectedValueOnce(new Error("no"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect(await tidyQuestions(items, 20_000)).toBeNull();
  });
});
