// Buyers ask for the same thing in the notice, the instructions and the form: the
// price, proof of insurance, or examples of similar work. They also mix in how to
// set out the reply, and rules for doing the job once it's won. The firm should
// only have to answer each thing once, and only what needs an answer.

import { zodResponseFormat } from "openai/helpers/zod";
import * as z from "zod";
import { CHAT_MODEL, openai } from "@/lib/openai";
import type { QuestionFields } from "@/lib/opportunity-questions";

const TidySchema = z.object({
  repeats: z.array(
    z.object({
      keep: z.number().describe("the item whose reply covers the others"),
      covered: z.array(z.number()).describe("the items it covers"),
    }),
  ),
  instructions: z.array(z.number()),
  on_the_job: z.array(z.number()),
});

export type Tidy = z.infer<typeof TidySchema>;

const PROMPT = `These are things a buyer asks a roofing firm for, read from several files of one tender. Each has a number, the file it came from, and whether it was read as a question (the firm writes an answer) or a requirement (the firm sends or confirms something). Find the ones the firm shouldn't have to answer.

repeats: the same thing is often asked for more than once in different words. When one full reply to an item would also fully answer others, give that item as "keep" and the others as "covered". For example "Complete the pricing schedule" covers "Submit your price", and "Give examples of similar work and say who will supervise" covers both "Give examples of similar work" and "Name the supervisor". Choose the fullest item as "keep", and a question ahead of a requirement. Keep items apart when they ask for different things, even about one subject: a price and a breakdown of day rates, holding insurance and sending the certificate, the same form for two roofs, or a method statement and a safety plan. If in doubt, keep them apart.

instructions: items that only say how to set out, order, label or send the reply, or that point to other items here, such as "Answer all three quality questions below, using the headings given". A reply would have nothing new to say. An item that asks for any fact, document, price or description of its own is not one.

on_the_job: requirements about doing the work after the firm has won, such as products, sizes, workmanship, protecting the site, reporting defects or handing over. Nothing is written, priced separately, confirmed or sent with the bid. If the buyer wants to hear about it in the bid, it is not one.

Leave out everything else. An item goes in one list at most.`;

/** "£10m", "£10 million" and "10,000,000" are the same figure. */
function figures(text: string): Set<string> {
  const found = text
    .toLowerCase()
    // Where to look is not something to answer.
    .replace(/\b(?:sections?|clauses?|pages?|paragraphs?|appendix) [\d.]+/g, "")
    .matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(m\b|million|k\b)?/g);
  return new Set(
    [...found].map(([, digits, unit]) => {
      const n = Number(digits.replace(/,/g, ""));
      return String(unit ? n * (unit === "k" ? 1_000 : 1_000_000) : n);
    }),
  );
}

/** Less than this is a wasted call. A long tender gets its own request. */
const MIN_TIDY_MS = 15_000;

const RANK: Record<string, number> = { high: 0, medium: 1, low: 2 };

const fileOf = (q: QuestionFields) => q.source_document_id ?? q.source_document;

/** Whether one reply could be too short, or marked separately, for the other. */
function differentRules(a: QuestionFields, b: QuestionFields): boolean {
  const share = (q: QuestionFields) => q.weighting?.match(/[\d.]+/)?.[0];
  return (
    [
      [a.word_limit, b.word_limit],
      [a.page_limit, b.page_limit],
      [a.char_limit, b.char_limit],
      [share(a), share(b)],
    ] as const
  ).some(([x, y]) => x != null && y != null && x !== y);
}

/**
 * One item for each set of repeats. A figure or a limit that the kept one doesn't
 * have would be lost, so those stay apart.
 */
export function mergeRepeats(
  items: QuestionFields[],
  repeats: Tidy["repeats"],
): QuestionFields[] {
  const merged = new Map<QuestionFields, QuestionFields>();
  const dropped = new Set<QuestionFields>();
  for (const { keep, covered } of repeats) {
    const kept = items[keep];
    if (!kept || kept.question_class === "guidance") continue;
    if (dropped.has(kept) || merged.has(kept)) continue;
    const has = figures(kept.question_text);
    const same = [...new Set(covered)]
      .flatMap((n) => items[n] ?? [])
      .filter(
        (q) =>
          q !== kept &&
          !dropped.has(q) &&
          !merged.has(q) &&
          // Twice in one file is usually two things, such as a form for each roof.
          // Files can share a name, so this goes by the file itself.
          fileOf(q) !== fileOf(kept) &&
          [...figures(q.question_text)].every((n) => has.has(n)) &&
          (q.question_class === "requirement" ||
            // A yes or a form can't stand in for a written answer.
            (q.question_class === "question" &&
              kept.question_class === "question" &&
              !differentRules(q, kept))),
      );
    if (same.length === 0) continue;
    const all = [kept, ...same];
    for (const q of same) dropped.add(q);
    const first = <K extends keyof QuestionFields>(key: K) =>
      all.find((q) => q[key] != null)?.[key] ?? null;
    // What a form counts for says nothing about a written answer.
    const alike = all.filter((q) => q.question_class === kept.question_class);
    merged.set(kept, {
      ...kept,
      word_limit: first("word_limit"),
      page_limit: first("page_limit"),
      char_limit: first("char_limit"),
      weighting: alike.find((q) => q.weighting != null)?.weighting ?? null,
      is_mandatory: all.some((q) => q.is_mandatory),
      priority: all.map((q) => q.priority).sort((a, b) => RANK[a] - RANK[b])[0],
      sort_order: Math.min(...all.map((q) => q.sort_order)),
      must_haves: all.some((q) => q.must_haves)
        ? all.flatMap((q) => q.must_haves ?? [])
        : null,
    });
  }
  return items.filter((q) => !dropped.has(q)).map((q) => merged.get(q) ?? q);
}

/** Words for something that goes in with the bid, whatever the model says. */
const FOR_THE_BID =
  /\b(?:submit|sign|declar\w*|certificates?|confirm|pricing|tenderers?|bidders?|evidence of|details of|(?:in|with) (?:the|your) (?:tender|bid|offer))\b/i;

/** Set by us, so it isn't mistaken for the buyer's own words. */
export const JOB_RULES_SECTION = "Doing the work";

function jobRules(rules: QuestionFields[]): QuestionFields {
  const topics = [
    ...new Set(rules.flatMap((q) => q.section_ref?.trim() || [])),
  ].slice(0, 4);
  return {
    ...rules[0],
    question_text: `The documents set rules for doing the work${
      topics.length > 0 ? `, under headings such as ${topics.join("; ")}` : ""
    }. There's nothing to write for these, but read them before you price.`,
    section_ref: JOB_RULES_SECTION,
    question_class: "guidance",
    question_type: "general",
    word_limit: null,
    page_limit: null,
    char_limit: null,
    weighting: null,
    is_mandatory: false,
    priority: "low",
    source_document: null,
    source_document_id: null,
    must_haves: null,
  };
}

/** Takes out what the firm shouldn't have to answer. */
export function applyTidy(
  items: QuestionFields[],
  tidy: Tidy,
): QuestionFields[] {
  // One that stands for others has to stay, or they'd all go.
  const stands = new Set(tidy.repeats.map(({ keep }) => items[keep]));
  const instructions = new Set(tidy.instructions.map((n) => items[n]));
  const onTheJob = new Set(tidy.on_the_job.map((n) => items[n]));
  // Never lose something that can rule the firm out.
  const safe = (q: QuestionFields) => !stands.has(q) && !q.must_haves?.length;
  const rules = items.filter(
    (q) =>
      onTheJob.has(q) &&
      safe(q) &&
      q.question_class === "requirement" &&
      !FOR_THE_BID.test(q.question_text),
  );
  const left = mergeRepeats(items, tidy.repeats)
    .filter((q) => !rules.some((r) => r.question_text === q.question_text))
    .map((q) =>
      instructions.has(q) && safe(q)
        ? {
            ...q,
            question_class: "guidance",
            weighting: null,
            is_mandatory: false,
            priority: "low",
          }
        : q,
    );
  return rules.length > 0 ? [...left, jobRules(rules)] : left;
}

/**
 * Null when there was no time or the AI didn't answer, so the list still needs
 * doing. Otherwise the shorter list, or the same one if nothing needed taking out.
 */
export async function tidyQuestions(
  items: QuestionFields[],
  timeoutMs: number,
): Promise<QuestionFields[] | null> {
  const wanted = items.filter((q) => q.question_class !== "guidance");
  if (wanted.length < 2) return items;
  if (timeoutMs < MIN_TIDY_MS) return null;
  // Files can share a name, so number them.
  const files = [...new Set(wanted.map(fileOf))];
  try {
    const completion = await openai.chat.completions.parse(
      {
        model: CHAT_MODEL,
        reasoning_effort: "low",
        messages: [
          { role: "system", content: PROMPT },
          {
            role: "user",
            content: wanted
              .map(
                (q, i) =>
                  `${i}. [file ${files.indexOf(fileOf(q)) + 1}, ${q.question_class}] ${q.question_text}`,
              )
              .join("\n"),
          },
        ],
        response_format: zodResponseFormat(TidySchema, "tidy"),
      },
      { timeout: timeoutMs, maxRetries: 0 },
    );
    const tidy = completion.choices[0]?.message.parsed;
    if (!tidy) return null;
    const place = (n: number) => (wanted[n] ? [items.indexOf(wanted[n])] : []);
    return applyTidy(items, {
      repeats: tidy.repeats.flatMap(({ keep, covered }) =>
        place(keep).map((k) => ({ keep: k, covered: covered.flatMap(place) })),
      ),
      instructions: tidy.instructions.flatMap(place),
      on_the_job: tidy.on_the_job.flatMap(place),
    });
  } catch (err) {
    console.error("[questions] could not tidy:", err);
    return null;
  }
}
