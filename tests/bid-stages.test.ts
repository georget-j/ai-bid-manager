import { describe, expect, it } from "vitest";
import { BID_STAGES, bidStage } from "@/lib/bid-stages";
import type { BidPipelineStatus } from "@/lib/procurement/types";

describe("bid stages", () => {
  it("shows every saved status as exactly one stage", () => {
    const statuses: BidPipelineStatus[] = [
      "new-match",
      "reviewing",
      "bid",
      "no-bid",
      "in-progress",
      "awaiting-review",
      "submitted",
      "won",
      "lost",
      "archived",
    ];
    expect(BID_STAGES.flatMap((s) => s.includes).sort()).toEqual(
      [...statuses].sort(),
    );
    expect(bidStage("reviewing").label).toBe("Saved");
    expect(bidStage("awaiting-review").label).toBe("Writing");
    expect(bidStage("archived").label).toBe("Not bidding");
  });

  it("saves a status that shows as the stage picked", () => {
    for (const stage of BID_STAGES) expect(bidStage(stage.key)).toBe(stage);
  });
});
