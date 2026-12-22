// Turning a generated answer into what the firm sees on its question card.

import type { RFPResponse } from "@/lib/schema";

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

/**
 * `response` must already have been through verifyCitations.
 *
 * An answer with nothing behind it is not saved as a draft: approving it would
 * send "we do not have enough information" to the buyer. The card shows what to
 * add instead.
 */
export function answerFields(response: RFPResponse): AnswerFields {
  const draft = response.draft_answer.trim();
  const unsupported = response.citations.length === 0;
  const level = unsupported ? "low" : (response.confidence?.level ?? "low");
  const claimedLow = (response.confidence?.level ?? "low") === "low";
  const keepDraft = draft !== "" && !(unsupported && claimedLow);

  const missing = response.missing_information
    .map((m) => m.item.trim())
    .filter(Boolean);
  const reason = [
    keepDraft && unsupported
      ? "Nothing in your details or documents backs this up. Check every claim before you approve it."
      : response.confidence?.reason?.trim(),
    missing.length > 0 ? `You need to add: ${missing.join("; ")}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    ...(keepDraft ? { ai_draft: draft } : {}),
    answer_status: keepDraft && level !== "low" ? "drafted" : "needs-review",
    confidence_level: level,
    confidence_score: SCORE[level],
    confidence_reason: reason || null,
    citations: keepDraft ? response.citations : [],
  };
}
