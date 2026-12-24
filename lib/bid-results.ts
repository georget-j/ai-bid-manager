// What a firm learns from a bid it didn't win: why, the scores and prices, and
// what the buyer said. Kept in bid_pipeline.result. Safe to import from server and
// client code.

import * as z from "zod";
import type { BidPipelineStatus } from "@/lib/procurement/types";

export const LOST_REASONS = [
  { key: "price", label: "Our price", short: "price" },
  { key: "quality", label: "Our written answers", short: "written answers" },
  {
    key: "must_have",
    label: "We didn't have something they needed",
    short: "a missing must-have",
  },
  {
    key: "paperwork",
    label: "Something was late or left out",
    short: "late or missing paperwork",
  },
  { key: "cancelled", label: "The buyer called it off", short: "cancelled" },
  { key: "unknown", label: "They haven't said", short: "not known" },
] as const;

type LostReason = (typeof LOST_REASONS)[number]["key"];

const text = (max: number) => z.string().trim().max(max);

export const BidResultSchema = z.object({
  reason: z
    .enum(LOST_REASONS.map((r) => r.key) as [LostReason, ...LostReason[]])
    .nullable(),
  /** What the buyer said. */
  said: text(3000),
  /** What the firm will do differently. */
  next_time: text(1000),
  winner: text(200),
  // As typed. Buyers give a price as a total, a rate or a share of the marks.
  our_price: text(60),
  their_price: text(60),
  our_score: text(60),
  their_score: text(60),
});

export type BidResult = z.infer<typeof BidResultSchema>;

export const EMPTY_RESULT: BidResult = {
  reason: null,
  said: "",
  next_time: "",
  winner: "",
  our_price: "",
  their_price: "",
  our_score: "",
  their_score: "",
};

export function hasResult(result: BidResult | null | undefined): boolean {
  return Boolean(result && Object.values(result).some(Boolean));
}

/** The buyer has published who won, on this notice or the one that replaced it. */
export function isAwarded(job: {
  status?: string | null;
  replaced_reason?: string | null;
}): boolean {
  return job.status === "awarded" || job.replaced_reason === "awarded";
}

/**
 * What a public buyer has to tell a firm that lost. Not for a job the firm added,
 * which may be private. docs/PROJECT_CONTEXT.md says where these come from.
 */
export function feedbackRights(inScotland: boolean): string {
  return inScotland
    ? "On larger public contracts in Scotland the buyer must give you its reasons if you ask in writing. Ask within 30 days of hearing. On smaller ones it doesn't have to, but it's worth asking."
    : "On larger public contracts the buyer must send you your scores and the reasons for them. On smaller ones it doesn't have to, but it's worth asking.";
}

/** An email asking the buyer why, for the firm to send itself. */
export function feedbackEmail(job: {
  title: string;
  buyer: string | null;
  firm: string | null;
}): string {
  return [
    `Hello${job.buyer ? ` ${job.buyer}` : ""},`,
    `Thank you for letting us bid for ${job.title}. We're sorry we weren't successful, and we'd like to do better next time.`,
    [
      "Please could you tell us:",
      "- our score for each question, and the winner's",
      "- where our answers lost marks, and what a better one would have had",
      "- how our price compared with the winner's",
      "- who won",
    ].join("\n"),
    "We'd like to hear about similar work in future.",
    `Thank you,\n${job.firm ?? "[your name]"}`,
  ].join("\n\n");
}

export interface FinishedBid {
  status: BidPipelineStatus;
  result: BidResult | null;
}

/** Fewer than this says nothing about how a firm is doing. */
const ENOUGH = 3;

/** "Won 2 of 5. Price was the reason twice." Null until there's enough to go on. */
export function resultsLine(bids: FinishedBid[]): string | null {
  const lost = bids.filter(
    (b) => b.status === "lost" && b.result?.reason !== "cancelled",
  );
  const won = bids.filter((b) => b.status === "won").length;
  const total = won + lost.length;
  if (total < ENOUGH) return null;
  const counts = LOST_REASONS.filter((r) => r.key !== "unknown")
    .map((r) => ({
      ...r,
      count: lost.filter((b) => b.result?.reason === r.key).length,
    }))
    .sort((a, b) => b.count - a.count);
  const line = `You've won ${won} of ${total}.`;
  const [top, second] = counts;
  // One loss isn't a pattern, and a tie has no main reason.
  if (top.count < 2 || top.count === second.count) return line;
  return `${line} The usual reason for losing is ${top.short} (${top.count} times).`;
}

export interface LastTime {
  title: string;
  opportunity_id: string;
  won: boolean;
  result: BidResult | null;
}

/** Buyers' names are typed differently from one notice to the next. */
export function sameBuyer(a: string | null, b: string | null): boolean {
  const plain = (name: string | null) =>
    (name ?? "")
      .toLowerCase()
      .replace(/&/g, "and")
      .replace(/\b(ltd|limited|plc)\b/g, "")
      .replace(/[^a-z0-9]/g, "");
  return plain(a) !== "" && plain(a) === plain(b);
}
