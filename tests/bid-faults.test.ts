/**
 * Faults found in the full test of bids: a document to send with answers missing,
 * typing lost, counts that disagreed, instructions repeated from the wrong file,
 * and a bid's stage lost when it came off My bids.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/openai", () => ({ openai: {}, CHAT_MODEL: "test" }));

/** A small stand-in for the two tables a bid moves between. */
const db = vi.hoisted(() => ({
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  failOn: null as string | null,
}));
vi.mock("@/lib/supabase-service", () => ({
  getServiceSupabase: () => ({
    from: (table: string) => {
      const rows = (db.tables[table] ??= []);
      const filters: Array<(r: Record<string, unknown>) => boolean> = [];
      let act = () => rows.filter((r) => filters.every((f) => f(r)));
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: (c: string, v: unknown) => {
          filters.push((r) => r[c] === v);
          return chain;
        },
        in: (c: string, v: unknown[]) => {
          filters.push((r) => v.includes(r[c]));
          return chain;
        },
        update: (values: Record<string, unknown>) => {
          act = () =>
            rows
              .filter((r) => filters.every((f) => f(r)))
              .map((r) => Object.assign(r, values));
          return chain;
        },
        delete: () => {
          act = () => {
            const gone = rows.filter((r) => filters.every((f) => f(r)));
            db.tables[table] = rows.filter((r) => !gone.includes(r));
            return gone;
          };
          return chain;
        },
        upsert: (
          row: Record<string, unknown>,
          options: { ignoreDuplicates?: boolean },
        ) => {
          act = () => {
            const same = rows.find(
              (r) =>
                r.org_id === row.org_id &&
                r.opportunity_id === row.opportunity_id,
            );
            if (same) {
              if (!options.ignoreDuplicates) Object.assign(same, row);
              return [same];
            }
            const added = { id: "new", status: "new-match", ...row };
            rows.push(added);
            return [added];
          };
          return chain;
        },
      };
      const run = async (one: boolean) => {
        if (db.failOn === table) {
          return { data: null, error: { message: "down" } };
        }
        const found = act();
        return { data: one ? (found[0] ?? null) : found, error: null };
      };
      chain.single = () => run(true);
      chain.maybeSingle = () => run(true);
      chain.then = (done: (r: unknown) => unknown) => run(false).then(done);
      return chain;
    },
  }),
}));

import { jobOrderProblem } from "@/lib/bid-dates";
import { checkMustHaves, type MustHave } from "@/lib/must-haves";
import {
  dropRepeatedInstructions,
  type QuestionFields,
} from "@/lib/opportunity-questions";
import {
  addToPipeline,
  markBidStarted,
  removeFromPipeline,
} from "@/lib/procurement/data";
import { isFromRules } from "@/lib/rfp-extract";
import { checkBeforeSending } from "@/lib/send-check";
import { unreadable } from "@/lib/tender-docs";
import {
  dropAllUnsaved,
  dropUnsaved,
  keepUnsaved,
  readUnsaved,
} from "@/lib/unsaved-answers";

describe("before a bid is downloaded to send", () => {
  const row = (over: object) => ({
    question_text: "How will you do it?",
    question_class: "question",
    is_mandatory: false,
    answer_status: "approved",
    ai_draft: "Carefully.",
    ...over,
  });

  it("names scored questions it would leave out, though they aren't must-haves", () => {
    const open = row({ answer_status: "drafted", question_text: "Programme?" });
    const check = checkBeforeSending(
      [
        row({}),
        open,
        row({ question_class: "guidance", answer_status: "unanswered" }),
      ],
      null,
    );
    expect(check.leftOut).toEqual([open]);
    expect(check.mustFinish).toEqual([]);
    expect(check.empty).toBe(false);
  });

  it("has nothing to send when nothing is done", () => {
    expect(
      checkBeforeSending([row({ answer_status: "unanswered" })], null).empty,
    ).toBe(true);
  });

  it("points out answers over the buyer's limit, but only those going out", () => {
    const long = Array(12).fill("roof").join(" ");
    const over = row({ word_limit: 10, ai_draft: long });
    const check = checkBeforeSending(
      [
        over,
        row({ word_limit: 10, ai_draft: long, answer_status: "drafted" }),
        row({ word_limit: 20, ai_draft: long }),
      ],
      null,
    );
    expect(check.tooLong).toEqual([over]);
  });
});

describe("typing that isn't saved", () => {
  beforeEach(() => {
    const kept: Record<string, string> = {};
    const methods = {
      getItem: (k: string) => kept[k] ?? null,
      setItem: (k: string, v: string) => void (kept[k] = v),
      removeItem: (k: string) => void delete kept[k],
    };
    const localStorage = new Proxy(kept, {
      get: (t, k: string) => methods[k as "getItem"] ?? t[k],
    });
    vi.stubGlobal("window", { localStorage });
  });

  it("is kept for its own question until it is dropped", () => {
    keepUnsaved("q1", { text: "Half an answer", base: "t1" });
    expect(readUnsaved("q1")).toEqual({ text: "Half an answer", base: "t1" });
    expect(readUnsaved("q2")).toBeNull();
    dropUnsaved("q1");
    expect(readUnsaved("q1")).toBeNull();
  });

  it("goes when someone signs out, and leaves everything else", () => {
    window.localStorage.setItem("other", "stays");
    keepUnsaved("q1", { text: "a", base: "t" });
    keepUnsaved("q2", { text: "b", base: "t" });
    dropAllUnsaved();
    expect(readUnsaved("q1")).toBeNull();
    expect(readUnsaved("q2")).toBeNull();
    expect(window.localStorage.getItem("other")).toBe("stays");
  });

  it("does no harm where the browser blocks storage", () => {
    vi.stubGlobal("window", {
      get localStorage(): Storage {
        throw new Error("blocked");
      },
    });
    expect(() => keepUnsaved("q1", { text: "a", base: "t" })).not.toThrow();
    expect(readUnsaved("q1")).toBeNull();
  });
});

describe("a must-have the tender asks for twice", () => {
  const cover = (amount: number): MustHave => ({
    kind: "public_liability",
    amount,
    names: [],
    or_equivalent: false,
    can_get_later: false,
    label: "",
  });
  const today = { today: "2026-12-24", deadline: null };
  const key = "public_liability|10000000";
  const asked = { id: "a", must_haves: [cover(10_000_000)] };
  const answered = {
    id: "b",
    must_haves: [cover(10_000_000)],
    must_answers: { [key]: "yes" as const },
  };

  it("counts the firm's answer whichever one it was given on", () => {
    for (const rows of [
      [asked, answered],
      [answered, asked],
    ]) {
      expect(checkMustHaves(rows, null, today)).toMatchObject([
        // The answer is changed where it was given.
        { questionId: "b", key, answer: "yes", status: "meets" },
      ]);
    }
  });

  it("doesn't take a yes to a smaller amount as a yes to a bigger one", () => {
    const smaller = {
      id: "c",
      must_haves: [cover(5_000_000)],
      must_answers: { "public_liability|5000000": "yes" as const },
    };
    expect(checkMustHaves([smaller, asked], null, today)).toMatchObject([
      { questionId: "a", answer: null, status: "check" },
    ]);
  });
});

describe("the buyer's instructions", () => {
  const rules =
    "Answers must be no more than 500 words. Submit your response through the council's In-tend portal by noon.";
  const own =
    "Ref: S1  Question: What will you do to employ local people?  Limit: 200 words";

  it("leaves out an item copied from another file's limits", () => {
    expect(
      isFromRules(
        "Submit your response through the council's In-tend portal by noon.",
        own,
        rules,
      ),
    ).toBe(true);
  });

  it("keeps an item from this file, reworded or in both", () => {
    expect(
      isFromRules("What will you do to employ local people?", own, rules),
    ).toBe(false);
    expect(
      isFromRules("Explain how you will hire apprentices nearby", own, rules),
    ).toBe(false);
    expect(
      isFromRules("Answers must be no more than 500 words.", rules, rules),
    ).toBe(false);
  });

  const item = (question_text: string, question_class = "guidance") =>
    ({ question_text, question_class }) as QuestionFields;

  it("are listed once, in the fullest wording", () => {
    const full = item("Submit through In-tend by noon on 5 January.");
    expect(
      dropRepeatedInstructions([
        item("Submit through In-tend."),
        item("Do not include prices."),
        full,
      ]),
    ).toEqual([full, item("Do not include prices.")]);
  });

  it("are listed once when one says what two others do", () => {
    const both = item("Submit through In-tend. Do not include prices.");
    expect(
      dropRepeatedInstructions([
        item("Submit through In-tend."),
        item("Do not include prices."),
        both,
      ]),
    ).toEqual([both]);
  });

  it("never drops a question, or an instruction with a different number", () => {
    const items = [
      item("Describe the roof at the school", "question"),
      item("Describe the roof at the school hall", "question"),
      item("Keep Part A under 5 pages"),
      item("Keep Part B under 9 pages"),
    ];
    expect(dropRepeatedInstructions(items)).toEqual(items);
  });
});

describe("a file that can't be read", () => {
  it("says what to do about it", () => {
    const locked = Object.assign(new Error("No password given"), { code: 1 });
    expect(unreadable("ITT.pdf", locked)).toMatch(/locked with a password/);
    expect(unreadable("ITT.pdf", new Error("bad XRef"))).toMatch(/damaged/);
    expect(unreadable("ITT.pdf")).toMatch(/may be a scan/);
    expect(unreadable("ITT.docx")).not.toMatch(/scan/);
  });
});

describe("taking a bid off My bids", () => {
  const bid = {
    id: "b1",
    org_id: "org-1",
    opportunity_id: "job-1",
    status: "lost",
    client_id: null as string | null,
    shown_jobs: ["past-1"],
    result: { reason: "price" },
  };
  beforeEach(() => {
    db.failOn = null;
    db.tables = { bid_pipeline: [{ ...bid }], removed_bids: [] };
  });

  it("brings it back as it was when the firm adds it again", async () => {
    expect(await removeFromPipeline("b1", "org-1")).toBe(true);
    expect(db.tables.bid_pipeline).toEqual([]);
    expect(await addToPipeline("job-1", "org-1")).toMatchObject({
      status: "lost",
      shown_jobs: ["past-1"],
      result: { reason: "price" },
    });
    expect(db.tables.removed_bids).toEqual([]);
  });

  it("brings it back when the firm asks for the questions again", async () => {
    await removeFromPipeline("b1", "org-1");
    await markBidStarted("job-1", "org-1");
    expect(db.tables.bid_pipeline).toMatchObject([{ status: "lost" }]);
  });

  it("stays a client's bid", async () => {
    db.tables.bid_pipeline[0].client_id = "client-1";
    await removeFromPipeline("b1", "org-1");
    expect(await addToPipeline("job-1", "org-1")).toMatchObject({
      client_id: "client-1",
    });
  });

  it("leaves another firm's bid alone", async () => {
    expect(await removeFromPipeline("b1", "org-2")).toBe(false);
    expect(db.tables.bid_pipeline).toHaveLength(1);
  });

  it("takes nothing off when its details couldn't be kept", async () => {
    db.failOn = "removed_bids";
    await expect(removeFromPipeline("b1", "org-1")).rejects.toThrow();
    expect(db.tables.bid_pipeline).toHaveLength(1);
  });
});

describe("the dates on a won job", () => {
  const start = { kind: "start", on_date: "2027-05-10" };
  it("can't finish before it starts", () => {
    expect(
      jobOrderProblem([start, { kind: "finish", on_date: "2027-04-10" }]),
    ).toMatch(/finish is before the start/);
    expect(
      jobOrderProblem([start, { kind: "defects_end", on_date: "2027-01-01" }]),
    ).toMatch(/before the job starts/);
  });
  it("can be one day, or only partly known", () => {
    expect(
      jobOrderProblem([start, { kind: "finish", on_date: "2027-05-10" }]),
    ).toBeNull();
    expect(
      jobOrderProblem([{ kind: "finish", on_date: "2027-05-10" }]),
    ).toBeNull();
  });
});
