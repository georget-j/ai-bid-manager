// Roofing notices stored before we kept who won, when a contract ends or when a job
// is due to open. Reading 90 days again covers recent ones. This asks Find a Tender
// for the older ones one at a time, a few in each run until none are left.

import { fetchFeedJson, RateLimitedError } from "@/lib/catalog/feed";
import { roofingFilter } from "@/lib/local-buyers";
import { getServiceSupabase } from "@/lib/supabase-service";
import { findTenderConnector } from "./connectors/find-tender";
import type { NormalizedOpportunity } from "./types";

const PER_RUN = 40;
const PAUSE_MS = 500;

/** Only what the first reading missed, and never a blank over something known. */
function missedDetails(opp: NormalizedOpportunity): Record<string, unknown> {
  const found = {
    winners: opp.winners,
    how_bought: opp.howBought,
    value_amount: opp.valueAmount,
    contract_start_at: opp.contractStartAt,
    contract_end_at: opp.contractEndAt,
    expected_at: opp.expectedAt,
  };
  return Object.fromEntries(Object.entries(found).filter(([, v]) => v != null));
}

/** Returns how many notices were read. */
export async function fillInRoofingDetails(budgetMs: number): Promise<number> {
  const deadline = Date.now() + budgetMs;
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from("opportunities")
    .select("id, source_notice_id")
    .eq("source_name", "find-tender")
    .in("procurement_stage", ["planning", "award"])
    .is("replaced_by", null)
    .is("added_by_org_id", null)
    .is("winners", null)
    .is("expected_at", null)
    .is("details_read_at", null)
    .or(roofingFilter())
    // Announced jobs first, then the newest contracts.
    .order("procurement_stage", { ascending: false })
    .order("published_at", { ascending: false })
    .limit(PER_RUN);
  if (error) throw new Error(`fill in: ${error.message}`);

  let read = 0;
  for (const row of data ?? []) {
    if (Date.now() > deadline) break;
    let details: Record<string, unknown> = {};
    try {
      const { releases } = (await fetchFeedJson(
        "Find a Tender",
        `${findTenderConnector.baseUrl}/api/1.0/ocdsReleasePackages/${encodeURIComponent(row.source_notice_id)}`,
      )) as { releases?: Array<{ id?: string }> };
      const release = releases?.find((r) => r.id === row.source_notice_id);
      if (release) {
        details = missedDetails(
          (await findTenderConnector.normalize(release))[0],
        );
      }
    } catch (err) {
      // Slowed down or not answering: leave the rest for the next run. Anything
      // else is about this notice, so don't keep asking for it.
      const message = err instanceof Error ? err.message : String(err);
      if (err instanceof RateLimitedError || !/returned 4\d\d/.test(message)) {
        console.error(`[fill-in] ${row.source_notice_id}: ${message}`);
        break;
      }
    }
    const { error: saveError } = await supabase
      .from("opportunities")
      .update({ ...details, details_read_at: new Date().toISOString() })
      .eq("id", row.id);
    if (saveError) throw new Error(`fill in: ${saveError.message}`);
    read++;
    await new Promise((r) => setTimeout(r, PAUSE_MS));
  }
  return read;
}
