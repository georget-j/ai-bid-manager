// Turning a generated answer into what the firm sees on its question card.

import { dropSentences } from "@/lib/answer-gaps";
import type { RetrievedChunk, RFPResponse } from "@/lib/schema";

const SCORE = { high: 85, medium: 60, low: 35 } as const;

export interface AnswerFields {
  /** Left out when there is no draft, so an earlier answer isn't blanked. */
  ai_draft?: string;
  answer_status: "drafted" | "needs-review";
  confidence_level: "high" | "medium" | "low";
  confidence_score: number;
  confidence_reason: string | null;
  citations: RFPResponse["citations"];
}

/** A gap the AI left for the firm to fill, such as "[ADD: start date]". */
const GAP = /\[ADD:/i;

export function hasGaps(text: string): boolean {
  return GAP.test(text);
}

/**
 * The model names its sources in `citations`, in `supporting_evidence`, or
 * both. Use either, so a sourced answer isn't reported as having no source.
 */
function sources(
  response: RFPResponse,
  chunks: RetrievedChunk[],
): RFPResponse["citations"] {
  const cited = new Set(response.citations.map((c) => c.chunk_id));
  const titles = new Map(chunks.map((c) => [c.id, c.document_title]));
  const extra: RFPResponse["citations"] = [];
  for (const evidence of response.supporting_evidence) {
    for (const id of evidence.source_chunk_ids) {
      const title = titles.get(id);
      if (!title || cited.has(id)) continue;
      cited.add(id);
      extra.push({
        source_title: title,
        chunk_id: id,
        excerpt: evidence.claim,
        relevance: evidence.strength,
      });
    }
  }
  return [...response.citations, ...extra];
}

const OURS =
  "(?:our (?:\\w+ ){0,2}(?:information|material|evidence|details|sources?)|(?:the|this) (?:source|supplied|available|provided) (?:information|material|evidence|sources?))";
const NOTES = [
  new RegExp(
    `\\b${OURS}\\b[^.]*\\b(?:(?:do|does|did)(?: not|n[’']t)|cannot|can[’']t)\\b`,
    "i",
  ),
  new RegExp(`\\b(?:not|isn[’']t|nothing|no)\\b[^.]*\\bin ${OURS}\\b`, "i"),
  /\bwe (?:will not|won[’']t|do not|don[’']t|cannot|can[’']t|are not|aren[’']t)(?: be)?(?: able to)? (?:claim|claiming)\b/i,
];

/**
 * A sentence about what the firm hasn't told us, such as "Our current information
 * does not set out the number of staff". The model is told not to write these to
 * the buyer, and sometimes does.
 */
function isNoteToFirm(sentence: string): boolean {
  return NOTES.some((note) => note.test(sentence));
}

/** The model's own words for its workings, which mean nothing to a roofer. */
const JARGON =
  /\b(?:sources?|chunks?|knowledge base|draft_answer|(?:direct|strong|weak|no|supporting|specific) evidence|evidence (?:shows?|confirms?|supports?|is|does|provided))\b/i;

const PLAIN_REASON = {
  high: null,
  medium: "Read this one closely before you mark it as done.",
  low: "We had little to go on for this one, so check every line.",
} as const;

/**
 * `response` must already have been through verifyCitations.
 *
 * An answer with nothing behind it is not saved as a draft: approving it would
 * send "we do not have enough information" to the buyer. The card shows what to
 * add instead.
 */
export function answerFields(
  response: RFPResponse,
  chunks: RetrievedChunk[],
): AnswerFields {
  const written = response.draft_answer.trim();
  const draft = dropSentences(written, isNoteToFirm);
  const cut = draft !== written;
  const citations = sources(response, chunks);
  const unsupported = citations.length === 0;
  const level = unsupported ? "low" : (response.confidence?.level ?? "low");
  const claimedLow = (response.confidence?.level ?? "low") === "low";
  const keepDraft = draft !== "" && !(unsupported && claimedLow);

  const missing = response.missing_information
    .map((m) => m.item.trim().replace(/^you (?:need to|must|should) /i, ""))
    .filter(Boolean)
    .map((item) => item[0].toUpperCase() + item.slice(1).replace(/\.$/, ""));
  const gaps = keepDraft && hasGaps(draft);
  const said = response.confidence?.reason?.trim();
  const reason = [
    keepDraft && unsupported
      ? "Nothing in your details or documents backs this up. Check every line before you mark it as done."
      : said && !JARGON.test(said)
        ? said
        : PLAIN_REASON[level],
    // Each gap has its own box on the card, so listing them too would be twice.
    missing.length > 0 && !gaps
      ? `You need to add: ${missing.join("; ")}`
      : null,
  ]
    .filter(Boolean)
    .join("\n");

  const settled =
    keepDraft &&
    !gaps &&
    !cut &&
    (level === "high" || (level === "medium" && missing.length === 0));

  return {
    ...(keepDraft ? { ai_draft: draft } : {}),
    answer_status: settled ? "drafted" : "needs-review",
    confidence_level: level,
    confidence_score: SCORE[level],
    confidence_reason: reason || null,
    citations: keepDraft ? citations : [],
  };
}
