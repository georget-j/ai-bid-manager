import type { BidPipelineStatus } from "@/lib/procurement/types";

export interface BidStage {
  /** The status saved when someone picks this stage. */
  key: BidPipelineStatus;
  label: string;
  /** Finer statuses from before, shown as this stage. */
  includes: BidPipelineStatus[];
  done: boolean;
}

/** The stages a bid goes through on My bids. */
export const BID_STAGES: BidStage[] = [
  {
    key: "new-match",
    label: "Saved",
    includes: ["new-match", "reviewing", "bid"],
    done: false,
  },
  {
    key: "in-progress",
    label: "Writing",
    includes: ["in-progress", "awaiting-review"],
    done: false,
  },
  { key: "submitted", label: "Sent", includes: ["submitted"], done: false },
  { key: "won", label: "Won", includes: ["won"], done: true },
  { key: "lost", label: "Lost", includes: ["lost"], done: true },
  {
    key: "no-bid",
    label: "Not bidding",
    includes: ["no-bid", "archived"],
    done: true,
  },
];

export function bidStage(status: BidPipelineStatus): BidStage {
  return BID_STAGES.find((s) => s.includes.includes(status)) ?? BID_STAGES[0];
}
