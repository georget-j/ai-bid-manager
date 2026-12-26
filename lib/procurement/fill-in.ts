// Notices stored before we read all of the details below: who won, when a contract
// ends or a job is due to open, whether only local firms can bid, and the last day to
// apply when it isn't given in the usual place. This asks Find a Tender for them one at a time, a few in each run
// until none are left.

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
    deadline_at: opp.deadlineAt,
    contract_start_at: opp.contractStartAt,
    contract_end_at: opp.contractEndAt,
    expected_at: opp.expectedAt,
    local_only: opp.localOnly?.place,
    local_only_words: opp.localOnly?.words,
  };
  return Object.fromEntries(Object.entries(found).filter(([, v]) => v != null));
}

interface Unread {
  id: string;
  source_notice_id: string;
  local_only: string | null;
}

function stored() {
  return getServiceSupabase()
    .from("opportunities")
    .select("id, source_notice_id, local_only")
    .eq("source_name", "find-tender")
    .is("replaced_by", null)
    .is("added_by_org_id", null);
}

const notRead = () => stored().is("details_read_at", null);

/**
 * Jobs on the open list we haven't read for whether only local firms can bid. That
 * takes in the ones stored with no last day or no value.
 */
function openJobs(only?: string) {
  const jobs = stored()
    .eq("status", "active")
    .is("local_only", null)
    .or(`deadline_at.is.null,deadline_at.gte."${new Date().toISOString()}"`);
  return (only ? jobs.or(only) : jobs)
    .order("published_at", { ascending: false })
    .limit(PER_RUN);
}

/** The most useful first: roofing jobs, then roofing buyers, then other trades. */
async function nextToRead() {
  const searches = [
    () => openJobs(roofingFilter()),
    () =>
      notRead()
        .in("procurement_stage", ["planning", "award"])
        .is("winners", null)
        .is("expected_at", null)
        .or(roofingFilter())
        // Announced jobs first, then the newest contracts.
        .order("procurement_stage", { ascending: false })
        .order("published_at", { ascending: false })
        .limit(PER_RUN),
    () => openJobs(),
  ];
  const rows = new Map<string, Unread>();
  for (const search of searches) {
    if (rows.size >= PER_RUN) break;
    const { data, error } = await search();
    // One slow search mustn't stop the jobs the others find.
    if (error) console.error(`[fill-in] search failed: ${error.message}`);
    for (const row of data ?? []) rows.set(row.id, row);
  }
  return [...rows.values()].slice(0, PER_RUN);
}

/** Returns how many notices were read. */
export async function fillInDetails(budgetMs: number): Promise<number> {
  const deadline = Date.now() + budgetMs;
  const supabase = getServiceSupabase();

  let read = 0;
  for (const row of await nextToRead()) {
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
      .update({
        // Read, and it doesn't say. Without this it would be asked for every time.
        ...(row.local_only === null && { local_only: "" }),
        ...details,
        details_read_at: new Date().toISOString(),
      })
      .eq("id", row.id);
    if (saveError) throw new Error(`fill in: ${saveError.message}`);
    read++;
    await new Promise((r) => setTimeout(r, PAUSE_MS));
  }
  return read;
}
