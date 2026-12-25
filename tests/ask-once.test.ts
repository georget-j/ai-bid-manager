/** A must-have the firm has, and a thing asked for in two files, is asked for once. */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase-service", () => ({ getServiceSupabase: vi.fn() }));
vi.mock("@/lib/openai", () => ({ openai: {}, CHAT_MODEL: "test" }));

import { mergeGroups } from "@/lib/merge-requirements";
import {
  checkMustHaves,
  requirementStatement,
  type MustHave,
} from "@/lib/must-haves";
import { confirmedFacts, planReplies } from "@/lib/must-haves-store";
import type { QuestionFields } from "@/lib/opportunity-questions";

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
      asks("Bidders must hold CHAS or SMAS.", [
        must({ kind: "accreditation", names: ["CHAS", "SMAS"] }),
      ]),
    ).toBeNull();
    expect(
      asks("Bidders must hold CHAS.", [
        must({ kind: "accreditation", names: ["CHAS"] }),
      ]),
    ).toBe("We hold CHAS.");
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

describe("the same thing asked for in two files", () => {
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

  it("is kept once, in the fullest words, and stays a must-have", () => {
    const items = [
      item("Submit your price.", { is_mandatory: true, priority: "high" }),
      item("Complete the pricing schedule, excluding VAT.", {
        source_document: "Form",
        sort_order: 4,
        weighting: "40%",
      }),
      item("Sign the declaration.", { sort_order: 5 }),
    ];
    expect(mergeGroups(items, [[0, 1]])).toMatchObject([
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
    const form = { source_document: "Form" };
    expect(
      mergeGroups(
        [item("Hold £10m cover."), item("Hold insurance cover of £5m.", form)],
        [[0, 1]],
      ),
    ).toHaveLength(2);
    expect(
      mergeGroups(
        [
          item("Hold £10m cover."),
          item("Hold insurance cover of £10 million.", form),
        ],
        [[0, 1]],
      ),
    ).toHaveLength(1);
    expect(
      mergeGroups(
        [item("Price the hall."), item("Price the library.")],
        [
          [0, 1],
          [0, 9],
        ],
      ),
    ).toHaveLength(2);
  });
});
