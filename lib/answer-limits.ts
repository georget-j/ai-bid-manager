// How long the buyer says an answer may be, and how much it counts for.
// Buyers set limits in words, pages or characters, and the three never mix:
// "2 sides of A4" is not 2 words.

import { countWords } from "@/lib/answer-format";
import { withWordLimit } from "@/lib/prompts";

export interface AnswerLimits {
  word_limit?: number | null;
  page_limit?: number | null;
  char_limit?: number | null;
}

/** A full side of A4 at 11 point, with a heading or two. */
export const WORDS_PER_PAGE = 450;

/** Below this, a "word limit" is a page count or a question number misread. */
const SHORTEST_WORD_LIMIT = 10;

const usable = (n: number | null | undefined): n is number =>
  typeof n === "number" && Number.isFinite(n) && n > 0;

const plural = (n: number, unit: string) =>
  `${n.toLocaleString("en-GB")} ${unit}${n === 1 ? "" : "s"}`;

export function cleanLimits(limits: AnswerLimits): Required<AnswerLimits> {
  const { word_limit, page_limit, char_limit } = limits;
  return {
    word_limit:
      usable(word_limit) && word_limit >= SHORTEST_WORD_LIMIT
        ? Math.round(word_limit)
        : null,
    page_limit: usable(page_limit) ? page_limit : null,
    char_limit: usable(char_limit) ? Math.round(char_limit) : null,
  };
}

/** "500 words", "2 pages", or null when the buyer set no limit. */
export function limitText(limits: AnswerLimits): string | null {
  const l = cleanLimits(limits);
  const parts = [
    l.word_limit && plural(l.word_limit, "word"),
    l.page_limit && plural(l.page_limit, "page"),
    l.char_limit && plural(l.char_limit, "character"),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

/** The question as the AI sees it, with its limit in terms it can keep to. */
export function withLimits(question: string, limits: AnswerLimits): string {
  const l = cleanLimits(limits);
  let text = withWordLimit(question, l.word_limit);
  if (l.page_limit) {
    text += ` (Limit: ${plural(l.page_limit, "page")} of A4, about ${Math.round(l.page_limit * WORDS_PER_PAGE)} words)`;
  }
  if (l.char_limit) {
    text += ` (Limit: ${plural(l.char_limit, "character")} including spaces, about ${Math.round(l.char_limit / 6.5)} words)`;
  }
  return text;
}

/** How long an answer is against its limit, for the counter under it. */
export function lengthNote(
  text: string,
  limits: AnswerLimits,
): { text: string; over: boolean } {
  const l = cleanLimits(limits);
  const words = countWords(text);
  const notes = [
    `${words.toLocaleString("en-GB")}${l.word_limit ? ` / ${l.word_limit.toLocaleString("en-GB")}` : ""} words`,
  ];
  let over = l.word_limit !== null && words > l.word_limit;
  if (l.page_limit) {
    const pages = words / WORDS_PER_PAGE;
    notes.push(
      `about ${Math.max(0.1, pages).toFixed(1)} of ${plural(l.page_limit, "page")}`,
    );
    over ||= pages > l.page_limit;
  }
  if (l.char_limit) {
    notes.push(
      `${text.length.toLocaleString("en-GB")} / ${plural(l.char_limit, "character")}`,
    );
    over ||= text.length > l.char_limit;
  }
  return { text: notes.join(" · "), over };
}

/** "12.6%" → 12.6, to put the heaviest question first. 0 when none is given. */
export function weightValue(weighting: string | null | undefined): number {
  return Number(weighting?.match(/\d+(?:\.\d+)?/)?.[0] ?? 0);
}

const PRIORITY_RANK: Record<string, number> = { high: 0, medium: 1, low: 2 };

/** Must-haves first, then the most marks, then what the AI judged important. */
export function byImportance(
  a: {
    is_mandatory: boolean;
    priority: string | null;
    weighting?: string | null;
  },
  b: {
    is_mandatory: boolean;
    priority: string | null;
    weighting?: string | null;
  },
): number {
  if (a.is_mandatory !== b.is_mandatory) return a.is_mandatory ? -1 : 1;
  const weight = weightValue(b.weighting) - weightValue(a.weighting);
  if (weight !== 0) return weight;
  return (
    (PRIORITY_RANK[a.priority ?? "medium"] ?? 1) -
    (PRIORITY_RANK[b.priority ?? "medium"] ?? 1)
  );
}

const RULE =
  /\b(?:words?|pages?|sides?|characters?)\b[^\n]{0,40}\b(?:limit|max|maximum|exceed|A4)|\b(?:limit|maximum|max\.?|exceed|up to|no more than|not more than)\b[^\n]{0,60}\b(?:words?|pages?|sides?|characters?)\b|\bweight(?:ing|ed|s)?\b|\bsides? of A4\b/gi;

const RULE_BEFORE = 300;
const RULE_AFTER = 900;
const MAX_RULE_CHARS = 6_000;

/**
 * The passages that set limits and weightings. They are often a table in one
 * file, with the questions in another, so each part is read alongside them.
 */
export function limitPassages(text: string): string {
  const spans: Array<[number, number]> = [];
  for (const match of text.matchAll(RULE)) {
    const start = Math.max(0, match.index - RULE_BEFORE);
    const end = Math.min(text.length, match.index + RULE_AFTER);
    const last = spans.at(-1);
    if (last && start <= last[1]) last[1] = end;
    else spans.push([start, end]);
  }
  return spans
    .map(([start, end]) => text.slice(start, end).trim())
    .join("\n…\n")
    .slice(0, MAX_RULE_CHARS);
}
