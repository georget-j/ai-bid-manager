import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { PRESET_SOURCE } from "@/lib/response-preset";

const mocks = vi.hoisted(() => ({
  org: vi.fn(),
  tidy: vi.fn(),
  save: vi.fn(),
  rows: [] as Record<string, unknown>[],
}));

/** Enough of the database to read rows, applying the filters a route asks for. */
function table() {
  let rows = mocks.rows;
  const step = (keep: (row: Record<string, unknown>) => boolean) => {
    rows = rows.filter(keep);
    return chain;
  };
  const chain: Record<string, unknown> = {
    select: () => chain,
    order: () => chain,
    eq: (key: string, value: unknown) => {
      return step((row) => row[key] === value);
    },
    neq: (key: string, value: unknown) => step((row) => row[key] !== value),
    in: (key: string, values: unknown[]) =>
      step((row) => values.includes(row[key])),
    maybeSingle: async () => ({ data: null }),
    then: (done: (result: unknown) => unknown) =>
      Promise.resolve({ data: rows, error: null }).then(done),
  };
  return chain;
}

vi.mock("@/lib/openai", () => ({ openai: {}, CHAT_MODEL: "test" }));
vi.mock("@/lib/org", () => ({ getRequestOrgId: mocks.org }));
vi.mock("@/lib/supabase-service", () => ({
  getServiceSupabase: () => ({ from: table }),
}));
vi.mock("@/lib/must-haves-store", () => ({
  settleMustHaves: vi.fn(async () => {}),
  confirmedFacts: vi.fn(async () => []),
}));
vi.mock("@/lib/merge-requirements", () => ({ tidyQuestions: mocks.tidy }));
vi.mock("@/lib/opportunity-questions", () => ({ saveQuestions: mocks.save }));

import { POST as answerAll } from "@/app/api/opportunities/[id]/questions/answer-all/route";
import { POST as tidy } from "@/app/api/opportunities/[id]/questions/tidy/route";

const row = (id: string, over = {}) => ({
  id,
  opportunity_id: "job",
  org_id: "firm",
  question_text: id,
  question_class: "requirement",
  answer_status: "unanswered",
  source_document: "Form",
  ...over,
});
const params = { params: Promise.resolve({ id: "job" }) };
const request = (body: unknown = {}) =>
  new Request("http://localhost", {
    method: "POST",
    body: JSON.stringify(body),
  }) as unknown as NextRequest;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.org.mockResolvedValue("firm");
  mocks.save.mockResolvedValue({ counts: { questions: 1 } });
});

describe("tidying a saved list", () => {
  it("only reads this firm's rows, and leaves our own headings out", async () => {
    mocks.rows = [
      row("price"),
      row("ours", { source_document: PRESET_SOURCE }),
      row("another firm's", { org_id: "other" }),
    ];
    mocks.tidy.mockImplementation(async (items) => items);
    const res = await tidy(request(), params);
    expect(await res.json()).toEqual({ counts: { questions: 1 } });
    expect(mocks.save.mock.calls[0][3]).toMatchObject([{ id: "price" }]);
  });

  it("saves nothing when the AI couldn't do it, or nobody is signed in", async () => {
    mocks.rows = [row("price")];
    mocks.tidy.mockResolvedValue(null);
    expect((await tidy(request(), params)).status).toBe(502);
    mocks.org.mockResolvedValue(null);
    expect((await tidy(request(), params)).status).toBe(401);
    expect(mocks.save).not.toHaveBeenCalled();
  });
});

describe("drafting answers", () => {
  it("writes nothing under a buyer's instruction, even when asked for it", async () => {
    mocks.rows = [row("headings", { question_class: "guidance" })];
    for (const body of [{}, { questionIds: ["headings"] }]) {
      const res = await answerAll(request(body), params);
      expect(await res.text()).toContain('{"total":0,"answered":0}');
    }
  });
});
