// Buyers ask for the same thing in the notice, the instructions and the form: the
// price, or proof of insurance. The firm should only have to answer it once.

import { zodResponseFormat } from "openai/helpers/zod";
import * as z from "zod";
import { CHAT_MODEL, openai } from "@/lib/openai";
import type { QuestionFields } from "@/lib/opportunity-questions";

const GroupsSchema = z.object({
  groups: z
    .array(z.array(z.number()))
    .describe("the numbers of items that ask for the same thing"),
});

const PROMPT = `These are things a buyer asks a roofing firm for, read from several files of one tender. The same thing is often asked for more than once in different words. Group the ones that a single reply would fully answer, such as "Submit your price" and "Complete the pricing schedule", or "Hold public liability insurance of £5m" in two files.

Keep items apart when they ask for different things, even about one subject: a price and a breakdown of day rates, holding insurance and sending the certificate, or two different forms. If in doubt, keep them apart. Return only groups of two or more.`;

/** "£10m", "£10 million" and "10,000,000" are the same figure. */
function figures(text: string): Set<string> {
  const found = text
    .toLowerCase()
    .matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(m\b|million|k\b)?/g);
  return new Set(
    [...found].map(([, digits, unit]) => {
      const n = Number(digits.replace(/,/g, ""));
      return String(unit ? n * (unit === "k" ? 1_000 : 1_000_000) : n);
    }),
  );
}

const RANK: Record<string, number> = { high: 0, medium: 1, low: 2 };

/**
 * One item for each group, in its fullest wording. A figure or a limit that the
 * fullest one doesn't have would be lost, so those stay apart.
 */
export function mergeGroups(
  items: QuestionFields[],
  groups: number[][],
): QuestionFields[] {
  const merged = new Map<QuestionFields, QuestionFields>();
  const dropped = new Set<QuestionFields>();
  for (const group of groups) {
    const members = [...new Set(group)]
      .flatMap((n) => items[n] ?? [])
      .filter(
        (q) =>
          q.question_class === "requirement" &&
          !dropped.has(q) &&
          !merged.has(q),
      )
      .sort((a, b) => b.question_text.length - a.question_text.length);
    const [fullest, ...rest] = members;
    if (!fullest) continue;
    const has = figures(fullest.question_text);
    const same = rest.filter(
      (q) =>
        // Twice in one file is usually two things, such as a form for each roof.
        q.source_document !== fullest.source_document &&
        [...figures(q.question_text)].every((n) => has.has(n)),
    );
    if (same.length === 0) continue;
    const all = [fullest, ...same];
    for (const q of same) dropped.add(q);
    const first = <K extends keyof QuestionFields>(key: K) =>
      all.find((q) => q[key] != null)?.[key] ?? null;
    merged.set(fullest, {
      ...fullest,
      word_limit: first("word_limit"),
      page_limit: first("page_limit"),
      char_limit: first("char_limit"),
      weighting: first("weighting"),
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

/** Leaves the list as it was if there's nothing to compare or no time to do it. */
export async function mergeRequirements(
  items: QuestionFields[],
  timeoutMs: number,
): Promise<QuestionFields[]> {
  const wanted = items.filter((q) => q.question_class === "requirement");
  const sources = new Set(wanted.map((q) => q.source_document));
  if (sources.size < 2 || timeoutMs < 3_000) return items;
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
              .map((q, i) => `${i}. [${q.source_document}] ${q.question_text}`)
              .join("\n"),
          },
        ],
        response_format: zodResponseFormat(GroupsSchema, "groups"),
      },
      { timeout: timeoutMs, maxRetries: 0 },
    );
    const groups = completion.choices[0]?.message.parsed?.groups ?? [];
    const place = new Map(wanted.map((q, i) => [i, items.indexOf(q)]));
    return mergeGroups(
      items,
      groups.map((g) => g.flatMap((n) => place.get(n) ?? [])),
    );
  } catch (err) {
    console.error("[requirements] could not merge:", err);
    return items;
  }
}
