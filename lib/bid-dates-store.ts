// Reading and saving a firm's dates. Every query is held to the firm's own rows.

import {
  mergeTenderDates,
  planDates,
  type BidDate,
  type SavedTenderDate,
  type TenderDate,
} from "@/lib/bid-dates";
import { getServiceSupabase } from "@/lib/supabase-service";

export const DATE_COLUMNS =
  "id, opportunity_id, kind, label, on_date, end_date, at_time, must_attend, done_at, amount, source_text, source_document";

/** The firm's dates for these jobs, by job. */
export async function getBidDates(
  orgId: string,
  opportunityIds: string[],
): Promise<Map<string, BidDate[]>> {
  const byJob = new Map<string, BidDate[]>();
  if (opportunityIds.length === 0) return byJob;
  const { data, error } = await getServiceSupabase()
    .from("bid_dates")
    .select(DATE_COLUMNS)
    .eq("org_id", orgId)
    .eq("hidden", false)
    .in("opportunity_id", opportunityIds);
  if (error) throw new Error(`Failed to load dates: ${error.message}`);
  for (const row of (data ?? []) as BidDate[]) {
    byJob.set(row.opportunity_id, [
      ...(byJob.get(row.opportunity_id) ?? []),
      row,
    ]);
  }
  return byJob;
}

/** Save the dates read from a tender, keeping whatever the firm has changed. */
export async function saveTenderDates(
  orgId: string,
  opportunityId: string,
  read: TenderDate[],
  readAll: boolean,
): Promise<void> {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from("bid_dates")
    .select("id, tender_key, edited, hidden, done_at")
    .eq("org_id", orgId)
    .eq("opportunity_id", opportunityId)
    .not("tender_key", "is", null);
  if (error) throw new Error(error.message);

  const plan = planDates(
    (data ?? []) as SavedTenderDate[],
    mergeTenderDates(read),
    readAll,
  );
  const now = new Date().toISOString();
  const results = await Promise.all([
    plan.insert.length > 0 &&
      supabase.from("bid_dates").upsert(
        plan.insert.map((d) => ({
          ...d,
          org_id: orgId,
          opportunity_id: opportunityId,
        })),
        {
          onConflict: "org_id,opportunity_id,tender_key",
          ignoreDuplicates: true,
        },
      ),
    ...plan.update.map(({ id, fields }) =>
      supabase
        .from("bid_dates")
        .update({ ...fields, updated_at: now })
        .eq("id", id)
        .eq("org_id", orgId),
    ),
    plan.deleteIds.length > 0 &&
      supabase
        .from("bid_dates")
        .delete()
        .in("id", plan.deleteIds)
        .eq("org_id", orgId),
  ]);
  for (const r of results) {
    if (r && r.error) throw new Error(r.error.message);
  }
}
