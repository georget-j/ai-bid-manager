// The firm's own results, read with the service role, so held to its own rows.

import { hasResult, sameBuyer, type LastTime } from "@/lib/bid-results";
import type { BidResult } from "@/lib/bid-results";
import { getServiceSupabase } from "@/lib/supabase-service";

/**
 * The firm's last finished bid to the same buyer. One it lost only counts when it
 * wrote something down. Bids for clients are left out, as they aren't its own.
 */
export async function getLastTime(
  orgId: string,
  opportunityId: string,
  buyer: string | null,
): Promise<LastTime | null> {
  if (!buyer) return null;
  const { data, error } = await getServiceSupabase()
    .from("bid_pipeline")
    .select(
      "opportunity_id, status, result, opportunity:opportunities(title, buyer_name)",
    )
    .eq("org_id", orgId)
    .is("client_id", null)
    .neq("opportunity_id", opportunityId)
    .in("status", ["won", "lost"])
    .order("updated_at", { ascending: false });
  if (error) throw new Error(`Failed to load past results: ${error.message}`);
  for (const row of data ?? []) {
    const job = Array.isArray(row.opportunity)
      ? row.opportunity[0]
      : row.opportunity;
    const result = row.result as BidResult | null;
    const won = row.status === "won";
    if (!job || !sameBuyer(job.buyer_name, buyer)) continue;
    if (won || hasResult(result)) {
      return {
        title: job.title,
        opportunity_id: row.opportunity_id,
        won,
        result,
      };
    }
  }
  return null;
}
