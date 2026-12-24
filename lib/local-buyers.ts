import {
  groupByBuyer,
  type AwardRow,
  type LocalBuyer,
} from "@/lib/buyers-near";
import { FOCUS_TENDER_FILTER } from "@/lib/focus";
import { titleTermFilter } from "@/lib/procurement/terms";
import { getServiceSupabase } from "@/lib/supabase-service";

const LOOK_BACK_DAYS = 365;
const DAY_MS = 86_400_000;

const COLUMNS =
  "id, title, buyer_name, buyer_region, region, source_name, source_url, cpv_codes, " +
  "lot_titles, value_amount, winners, how_bought, published_at, contract_start_at, contract_end_at";

/** Everyone who gave out a roofing contract in the last year. */
export async function listLocalBuyers(now = new Date()): Promise<LocalBuyer[]> {
  const { cpvPrefixes, titleTerms } = FOCUS_TENDER_FILTER;
  const roofing = [
    ...cpvPrefixes.map((p) => `cpv_search.ilike."% ${p}%"`),
    ...titleTerms.flatMap((t) => [
      titleTermFilter(t),
      titleTermFilter(t, "lot_titles"),
    ]),
  ].join(",");
  const PAGE = 1000;
  const rows: AwardRow[] = [];
  for (;;) {
    const { data, error } = await getServiceSupabase()
      .from("opportunities")
      .select(COLUMNS)
      .eq("procurement_stage", "award")
      .is("replaced_by", null)
      .is("added_by_org_id", null)
      .neq("status", "cancelled")
      .gte(
        "published_at",
        new Date(now.getTime() - LOOK_BACK_DAYS * DAY_MS).toISOString(),
      )
      .or(roofing)
      .order("published_at", { ascending: false })
      .order("id")
      .range(rows.length, rows.length + PAGE - 1);
    if (error) throw new Error(`local buyers: ${error.message}`);
    rows.push(...((data ?? []) as unknown as AwardRow[]));
    if (!data || data.length < PAGE) break;
  }
  return groupByBuyer(rows, now);
}
