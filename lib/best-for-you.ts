// "Best for you": the open jobs that suit a firm, best first. Home shows the top few
// and Find work the rest, so both go through here.
//
// The rules in lib/firm-jobs.ts and scoring.ts pick the jobs that could suit. The AI
// then reads those, and puts the ones that really do first.

import { jobDaysLeft } from "@/lib/dates";
import { keptFits, readMissingFits, type Fits } from "@/lib/job-fit-store";
import { listCandidatesForProfile } from "@/lib/procurement/data";
import {
  scoreOpportunity,
  type LeftOut,
  type ScoringResult,
} from "@/lib/procurement/scoring";
import type {
  OpportunityRow,
  OrganisationProfileRow,
} from "@/lib/procurement/types";
import { getServiceSupabase } from "@/lib/supabase-service";

const SAMPLE = 300;

export interface SuitableJob {
  opp: OpportunityRow;
  result: ScoringResult;
}

export interface BestForYou {
  /** Best first, without the ones already in My bids. */
  jobs: SuitableJob[];
  /** Jobs of the firm's trade that don't suit it, and why. */
  leftOut: LeftOut[];
}

const daysLeft = (opp: OpportunityRow) =>
  opp.deadline_at ? jobDaysLeft(opp.deadline_at) : Infinity;

/** Best fit first, then whichever closes soonest. */
export function rankJobs(
  opps: OpportunityRow[],
  profile: OrganisationProfileRow,
  fits: Fits,
): BestForYou {
  const scored = opps
    .filter((opp) => daysLeft(opp) >= 0)
    .map((opp) => ({
      opp,
      result: scoreOpportunity(opp, profile, fits.get(opp.id)),
    }))
    .filter((s) => s.result.relevant);
  return {
    jobs: scored
      .filter(
        (s) =>
          s.result.leftOut === null &&
          s.result.recommendedAction !== "do-not-bid",
      )
      .sort(
        (a, b) =>
          b.result.fitScore - a.result.fitScore ||
          daysLeft(a.opp) - daysLeft(b.opp),
      ),
    leftOut: scored.flatMap((s) => s.result.leftOut ?? []),
  };
}

/**
 * `later` is given when the page can't wait for the AI: it gets the work to do once
 * the page has been sent, and the next visit has the answers.
 */
export async function bestForYou(
  orgId: string,
  profile: OrganisationProfileRow,
  later?: (work: () => Promise<unknown>) => void,
): Promise<BestForYou> {
  const [saved, candidates] = await Promise.all([
    getServiceSupabase()
      .from("bid_pipeline")
      .select("opportunity_id")
      .eq("org_id", orgId),
    listCandidatesForProfile(profile, SAMPLE),
  ]);
  const inMyBids = new Set((saved.data ?? []).map((r) => r.opportunity_id));

  // Only the jobs the rules let through are worth asking the AI about.
  const possible = candidates.filter((opp) => {
    if (inMyBids.has(opp.id) || daysLeft(opp) < 0) return false;
    const { relevant, leftOut } = scoreOpportunity(opp, profile);
    return relevant && leftOut === null;
  });
  const kept = await keptFits(orgId, profile, possible);
  const read = () => readMissingFits(orgId, profile, possible, kept);
  if (later && kept.size < possible.length) later(read);

  const { jobs, leftOut } = rankJobs(
    candidates,
    profile,
    later ? kept : await read(),
  );
  return { jobs: jobs.filter((j) => !inMyBids.has(j.opp.id)), leftOut };
}
