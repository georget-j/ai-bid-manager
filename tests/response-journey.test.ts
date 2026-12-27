/**
 * The path a small trade firm takes from its profile to a finished response:
 * profile details reach the drafts, answers survive a second extraction, long
 * tenders are read in full, and the file for the buyer has no working notes.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import mammoth from "mammoth";
import {
  PROFILE_CHUNK_ID,
  profileChunk,
  profileFacts,
} from "@/lib/profile-facts";
import {
  isRewording,
  planQuestions,
  type ExistingQuestion,
  type QuestionFields,
} from "@/lib/opportunity-questions";
import { answerFields } from "@/lib/opportunity-answers";
import { draftAnswers } from "@/lib/draft-answers-client";
import { generateResponseDocx } from "@/lib/export-response-docx";
import type { OrganisationProfileRow } from "@/lib/procurement/types";
import type { RFPResponse } from "@/lib/schema";

const llm = vi.hoisted(() => ({ parse: vi.fn() }));
vi.mock("@/lib/openai", () => ({
  openai: { chat: { completions: { parse: llm.parse } } },
  CHAT_MODEL: "test-model",
}));

const PROFILE = {
  name: "Hartwell Flat Roofing Ltd",
  services: ["Roofing"],
  regions: ["North West England"],
  sectors: [],
  certifications: [],
  accreditations: ["CHAS"],
  social_value: [],
  annual_turnover: 1_400_000,
  employee_count: 11,
  insurance: {
    public_liability: {
      amount: 5_000_000,
      insurer: "Aviva",
      expires_at: "2027-08-31",
    },
    employers_liability: { amount: 10_000_000, expires_at: "2026-01-31" },
    professional_indemnity: 250_000,
  },
} as unknown as OrganisationProfileRow;

describe("profile details as a source", () => {
  const facts = profileFacts(PROFILE, new Date("2026-12-22"));

  it("states each detail the firm filled in", () => {
    expect(facts).toContain("Annual turnover: £1,400,000.");
    expect(facts).toContain("Accreditations: CHAS.");
    expect(facts).toContain(
      "Public liability insurance: £5,000,000 with Aviva, valid until 31 August 2027.",
    );
    expect(facts).toContain("Professional indemnity insurance: £250,000.");
  });

  it("says when a policy has run out", () => {
    expect(facts).toContain(
      "Employers' liability insurance: £10,000,000. This policy expired on 31 January 2026.",
    );
  });

  it("says nothing about details left blank", () => {
    expect(facts.join("\n")).not.toMatch(/VAT|Website|Sectors|undefined|null/);
    expect(profileChunk(null)).toBeNull();
    expect(profileChunk(PROFILE)?.id).toBe(PROFILE_CHUNK_ID);
  });
});

function fields(text: string, over: Partial<QuestionFields> = {}) {
  return {
    question_text: text,
    section_ref: null,
    question_type: "general",
    question_class: "question",
    word_limit: null,
    is_mandatory: true,
    priority: "high",
    source_document: "tender.pdf",
    source_document_id: null,
    sort_order: 0,
    ...over,
  } satisfies QuestionFields;
}

function saved(id: string, text: string, over: Partial<ExistingQuestion> = {}) {
  return {
    id,
    question_text: text,
    source_document: "tender.pdf",
    sort_order: 0,
    ai_draft: null,
    answer_status: "unanswered",
    ...over,
  } satisfies ExistingQuestion;
}

describe("pulling the questions out again", () => {
  it("keeps the answer when the question is still there", () => {
    const plan = planQuestions(
      [saved("1", "Provide a company overview.", { ai_draft: "We are…" })],
      [fields("Provide a  company overview."), fields("Describe your method.")],
    );
    expect(plan.update.map((u) => u.id)).toEqual(["1"]);
    expect(plan.update[0].fields).not.toHaveProperty("ai_draft");
    expect(plan.update[0].fields).not.toHaveProperty("answer_status");
    expect(plan.insert.map((q) => q.question_text)).toEqual([
      "Describe your method.",
    ]);
    expect(plan.deleteIds).toEqual([]);
  });

  it("never deletes an answered question, only untouched ones", () => {
    const plan = planQuestions(
      [
        saved("1", "Old question with work", { ai_draft: "Mine" }),
        saved("2", "Old question left alone"),
      ],
      [fields("Something new entirely")],
    );
    expect(plan.deleteIds).toEqual(["2"]);
  });

  it("keeps questions from a file that couldn't be read this time", () => {
    const plan = planQuestions(
      [saved("1", "From the pricing form", { source_document: "price.docx" })],
      [fields("Something new entirely")],
      new Set(["price.docx"]),
    );
    expect(plan.deleteIds).toEqual([]);
  });

  it("sends an approved answer back for review when the wording changed", () => {
    const plan = planQuestions(
      [
        saved("1", "Give details of two references for similar roofing work.", {
          ai_draft: "St Aidan's",
          answer_status: "approved",
        }),
      ],
      [fields("Give details of two references for similar roofing works.")],
    );
    expect(plan.insert).toEqual([]);
    expect(plan.update[0]).toMatchObject({
      id: "1",
      fields: { answer_status: "drafted" },
    });
  });

  it("does not mix up parts, lots or amounts", () => {
    const cost = (p: string) => `Provide the cost of Part ${p}, excluding VAT.`;
    expect(isRewording(cost("B"), cost("C"))).toBe(false);
    expect(isRewording(cost("A"), cost("B"))).toBe(false);
    expect(
      isRewording(
        "Confirm you hold £5 million public liability insurance cover.",
        "Confirm you hold £10 million public liability insurance cover.",
      ),
    ).toBe(false);
  });
});

function response(over: Partial<RFPResponse> = {}): RFPResponse {
  return {
    draft_answer: "We renewed the hall roof.",
    executive_summary: "",
    supporting_evidence: [],
    citations: [
      {
        source_title: "Projects",
        chunk_id: "c1",
        excerpt: "roof",
        relevance: "",
      },
    ],
    missing_information: [],
    confidence: { level: "high", reason: "Direct evidence." },
    suggested_next_actions: [],
    ...over,
  };
}

describe("what a generated answer becomes", () => {
  it("saves a supported answer as a draft", () => {
    expect(answerFields(response(), [])).toMatchObject({
      ai_draft: "We renewed the hall roof.",
      answer_status: "drafted",
      confidence_level: "high",
    });
  });

  it("saves no draft when there is nothing to say, and lists what to add", () => {
    const f = answerFields(
      response({
        draft_answer: "We do not have enough information to answer this.",
        citations: [],
        confidence: { level: "low", reason: "No evidence." },
        missing_information: [
          {
            item: "MCS certificate of your solar installer",
            why_it_matters: "",
            suggested_owner: "unknown",
          },
        ],
      } as Partial<RFPResponse>),
      [],
    );
    expect(f).not.toHaveProperty("ai_draft");
    expect(f.answer_status).toBe("needs-review");
    expect(f.confidence_reason).toBe(
      "We had little to go on for this one, so check every line.\nYou need to add: MCS certificate of your solar installer",
    );
  });

  it("finds the source when the model names it only as evidence", () => {
    const f = answerFields(
      response({
        citations: [],
        supporting_evidence: [
          {
            claim: "£5m cover",
            source_chunk_ids: [PROFILE_CHUNK_ID],
            strength: "strong",
          },
        ],
      }),
      [profileChunk(PROFILE)!],
    );
    expect(f.answer_status).toBe("drafted");
    expect(f.citations).toMatchObject([
      { source_title: "Your business details", excerpt: "£5m cover" },
    ]);
  });

  it("sends an answer with gaps to the firm to finish", () => {
    const f = answerFields(
      response({ draft_answer: "We start on [ADD: start date]." }),
      [],
    );
    expect(f.answer_status).toBe("needs-review");
  });

  it("keeps notes to the firm out of what the buyer reads", () => {
    const f = answerFields(
      response({
        draft_answer: `### Our jobs
We renewed the hall roof in 2024. Our current information does not set out the size of that roof.

- Four roofers were on site.
- We will not claim it as a like-for-like school project.

The tender documents do not give the access hours, so we will agree them with you.`,
        confidence: {
          level: "medium",
          reason: "The source confirms one job only.",
        },
      }),
      [],
    );
    expect(f.ai_draft).toBe(`### Our jobs
We renewed the hall roof in 2024.

- Four roofers were on site.

The tender documents do not give the access hours, so we will agree them with you.`);
    expect(f.answer_status).toBe("needs-review");
    expect(f.confidence_reason).toBe(
      "Read this one closely before you mark it as done.",
    );
  });

  it("never calls an answer without a source confident", () => {
    const f = answerFields(response({ citations: [] }), []);
    expect(f.ai_draft).toBeDefined();
    expect(f.answer_status).toBe("needs-review");
    expect(f.confidence_level).toBe("low");
  });
});

describe("drafting a long tender in rounds", () => {
  const stream = (ids: string[]) =>
    new Response(
      ids
        .map((id) => `event: progress\ndata: {"questionId":"${id}"}\n\n`)
        .join(""),
    );

  it("asks again for what the server left", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(stream(["1", "2"]))
      .mockResolvedValueOnce(stream(["3"]));
    vi.stubGlobal("fetch", fetchMock);
    const progress: number[] = [];
    const left = await draftAnswers("o", ["1", "2", "3"], (p) =>
      progress.push(p.answered),
    );
    expect(left).toBe(0);
    expect(progress).toEqual([1, 2, 3]);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      questionIds: ["3"],
    });
    vi.unstubAllGlobals();
  });

  it("stops when a round gets nowhere", async () => {
    const fetchMock = vi.fn(async () => stream([]));
    vi.stubGlobal("fetch", fetchMock);
    expect(await draftAnswers("o", ["1"])).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});

describe("reading long tender documents", () => {
  beforeEach(() => {
    llm.parse.mockReset();
  });

  it("reads past the first 30,000 characters and drops repeats", async () => {
    const { extractRFPQuestions } = await import("@/lib/rfp-extract");
    llm.parse.mockImplementation(
      async ({ messages }: { messages: { content: string }[] }) => {
        const found = messages[1].content.match(/Question \w+/g) ?? [];
        return {
          choices: [
            {
              message: {
                parsed: {
                  questions: found.map((text, i) => ({
                    id: i + 1,
                    section: "",
                    text,
                    topic: "general",
                    risk_level: "low",
                    question_class: "question",
                    word_limit: null,
                    mandatory: false,
                    priority: "medium",
                  })),
                },
              },
            },
          ],
        };
      },
    );
    const filler = "Background text about the site.\n";
    const text =
      "Question one\n" +
      filler.repeat(920) +
      "Question boundary\n" +
      filler.repeat(1500) +
      "Question last";
    const found = await extractRFPQuestions(text);
    expect(found.map((q) => q.text)).toEqual([
      "Question one",
      "Question boundary",
      "Question last",
    ]);
    expect(found.map((q) => q.id)).toEqual([1, 2, 3]);
  });

  it("doesn't list 'nothing found' as a question", async () => {
    const { extractRFPQuestions } = await import("@/lib/rfp-extract");
    const item = (text: string) => ({
      id: 1,
      section: "",
      text,
      topic: "general",
      risk_level: "low",
      question_class: "guidance",
      word_limit: null,
      mandatory: false,
      priority: "low",
    });
    llm.parse.mockResolvedValue({
      choices: [
        {
          message: {
            parsed: {
              questions: [
                "No specific questions, evaluation criteria or requirements are stated.",
                "There are no scored questions in this notice.",
                "No smoking is allowed on site. Confirm you accept this.",
                "Note: no more than 500 words.",
              ].map(item),
            },
          },
        },
      ],
    });
    const found = await extractRFPQuestions("An early notice");
    expect(found.map((q) => q.text)).toEqual([
      "No smoking is allowed on site. Confirm you accept this.",
      "Note: no more than 500 words.",
    ]);
  });
});

describe("the Word file", () => {
  const base = { section_ref: "Works", word_limit: 200, sort_order: 0 };
  const questions = [
    {
      ...base,
      id: "1",
      question_text: "Describe your method",
      question_class: "question" as const,
      ai_draft: "We lift by crane.",
      answer_status: "approved",
    },
    {
      ...base,
      id: "2",
      question_text: "Password protect your submission",
      question_class: "guidance" as const,
      ai_draft: null,
      answer_status: "unanswered",
    },
  ];
  const text = async (forBuyer: boolean) => {
    const file = await generateResponseDocx(
      { title: "Market hall roof", buyer_name: "Town Council" },
      "Hartwell Flat Roofing Ltd",
      questions,
      null,
      forBuyer,
    );
    return (await mammoth.extractRawText({ buffer: Buffer.from(file) })).value;
  };

  it("has no working notes in the buyer's copy", async () => {
    const copy = await text(true);
    expect(copy).toContain("We lift by crane.");
    expect(copy).not.toMatch(
      /Password protect|Word count|words max|Response Summary/,
    );
  });

  it("keeps the notes in the working copy", async () => {
    expect(await text(false)).toMatch(
      /Password protect[\s\S]*Response Summary/,
    );
  });
});
