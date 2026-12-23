// Turning a generated answer into what the firm sees on its question card.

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
  const draft = response.draft_answer.trim();
  const citations = sources(response, chunks);
  const unsupported = citations.length === 0;
  const level = unsupported ? "low" : (response.confidence?.level ?? "low");
  const claimedLow = (response.confidence?.level ?? "low") === "low";
  const keepDraft = draft !== "" && !(unsupported && claimedLow);

  const missing = response.missing_information
    .map((m) => m.item.trim())
    .filter(Boolean);
  const reason = [
    keepDraft && hasGaps(draft)
      ? "Fill in the parts marked [ADD: …] before you approve this."
      : null,
    keepDraft && unsupported
      ? "Nothing in your details or documents backs this up. Check every claim before you approve it."
      : response.confidence?.reason?.trim(),
    missing.length > 0 ? `You need to add: ${missing.join("; ")}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    ...(keepDraft ? { ai_draft: draft } : {}),
    answer_status:
      keepDraft && level !== "low" && !hasGaps(draft)
        ? "drafted"
        : "needs-review",
    confidence_level: level,
    confidence_score: SCORE[level],
    confidence_reason: reason || null,
    citations: keepDraft ? citations : [],
  };
}
