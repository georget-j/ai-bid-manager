import { groupByBuyer, type LocalBuyer } from "@/lib/buyers-near";
import { comingUp, type ComingJob, type NoticeRow } from "@/lib/coming-up";
import { FOCUS_TENDER_FILTER } from "@/lib/focus";
import { tradeFilters } from "@/lib/procurement/terms";
import { SharedReads } from "@/lib/share-read";
import { getServiceSupabase } from "@/lib/supabase-service";

const DAY_MS = 86_400_000;
/** Buyers are judged on what they bought lately. */
const BUYERS_DAYS = 365;
/** Far enough back to find a four-year contract that is about to end. */
const LOOK_BACK_DAYS = 4 * 365;

const COLUMNS =
  "id, title, buyer_name, buyer_region, region, source_name, source_notice_id, source_url, " +
  "cpv_codes, lot_titles, value_amount, winners, how_bought, published_at, " +
  "contract_start_at, contract_end_at, expected_at, procurement_stage";

/** Roofing by code, title, lot name or description, for a query's `or`. */
export function roofingFilter(): string {
  return tradeFilters(FOCUS_TENDER_FILTER).join(",");
}

interface LocalWork {
  buyers: LocalBuyer[];
  coming: ComingJob[];
}

/** Four years of notices to go through, and they change little in a day. */
const shared = new SharedReads(15 * 60_000);

/** Who gave out roofing contracts in the last year, and what is coming up. */
export function listLocalWork(): Promise<LocalWork> {
  return shared.get("work", () => findLocalWork(new Date()));
}

async function findLocalWork(now: Date): Promise<LocalWork> {
  const since = (days: number) =>
    new Date(now.getTime() - days * DAY_MS).toISOString();
  const PAGE = 1000;
  const rows: NoticeRow[] = [];
  for (;;) {
    const { data, error } = await getServiceSupabase()
      .from("opportunities")
      .select(COLUMNS)
      .in("procurement_stage", ["planning", "tender", "award"])
      .is("replaced_by", null)
      .is("added_by_org_id", null)
      .neq("status", "cancelled")
      .gte("published_at", since(LOOK_BACK_DAYS))
      .or(roofingFilter())
      .order("published_at", { ascending: false })
      .order("id")
      .range(rows.length, rows.length + PAGE - 1);
    if (error) throw new Error(`local buyers: ${error.message}`);
    rows.push(...((data ?? []) as unknown as NoticeRow[]));
    if (!data || data.length < PAGE) break;
  }
  const recent = Date.parse(since(BUYERS_DAYS));
  return {
    buyers: groupByBuyer(
      rows.filter(
        (r) =>
          r.procurement_stage === "award" &&
          Date.parse(r.published_at ?? "") >= recent,
      ),
      now,
    ),
    coming: comingUp(rows, now),
  };
}
