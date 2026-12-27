import {
  LARGEST_WIN,
  recentWins,
  SMALLEST_WIN,
  WON_WITHIN_DAYS,
  type BuilderWin,
  type WinRow,
} from "@/lib/builders";
import { groupByBuyer, type LocalBuyer } from "@/lib/buyers-near";
import {
  comingUp,
  namesRoofing,
  soonestFirst,
  type ComingJob,
  type NoticeRow,
} from "@/lib/coming-up";
import { endingOnRegisters } from "@/lib/contract-registers";
import { FOCUS_TENDER_FILTER } from "@/lib/focus";
import { tradeFilters } from "@/lib/procurement/terms";
import { readForAll, SharedReads } from "@/lib/share-read";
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
  wins: BuilderWin[];
}

/** Four years of notices to go through, and they change little in a day. */
const KEEP_SECONDS = 15 * 60;
const shared = new SharedReads(KEEP_SECONDS * 1000);

/** Who buys roofing, what is coming up, and builders who may need a roofer. */
export function listLocalWork(): Promise<LocalWork> {
  // Never more than a day old, however long since the last visitor.
  const day = new Date().toISOString().slice(0, 10);
  return shared.get("work", () =>
    readForAll(`local-work ${day}`, KEEP_SECONDS, () =>
      findLocalWork(new Date()),
    ),
  );
}

async function findLocalWork(now: Date): Promise<LocalWork> {
  // One after another, to go easy on the database.
  const rows = await roofingNotices(now);
  // The page is still worth showing without these two.
  const without = (error: unknown) => {
    console.error(error);
    return [];
  };
  const wider = await widerProgrammes(now).catch(without);
  const wins = await buildingWins(now).catch(without);
  const recent = Date.parse(since(now, BUYERS_DAYS));
  const known = new Set(rows.map((r) => r.id));
  return {
    buyers: groupByBuyer(
      rows.filter(
        (r) =>
          r.procurement_stage === "award" &&
          Date.parse(r.published_at ?? "") >= recent,
      ),
      now,
    ),
    coming: soonestFirst(
      [
        ...comingUp([...rows, ...wider.filter((r) => !known.has(r.id))], now),
        ...endingOnRegisters(now),
      ],
      now,
    ),
    wins: recentWins(wins, now),
  };
}

const since = (now: Date, days: number) =>
  new Date(now.getTime() - days * DAY_MS).toISOString();

/** Announced programmes that name roofing, less any that have opened since. */
async function widerProgrammes(now: Date): Promise<NoticeRow[]> {
  const { data, error } = await getServiceSupabase()
    .from("opportunities")
    .select(`${COLUMNS}, description, canonical_ocid`)
    .eq("procurement_stage", "planning")
    .is("replaced_by", null)
    .is("added_by_org_id", null)
    .neq("status", "cancelled")
    .gte("published_at", since(now, BUYERS_DAYS))
    .filter("description", "imatch", "\\yroof(s|ing)?\\y")
    .order("published_at", { ascending: false })
    .limit(500);
  if (error) throw new Error(`wider programmes: ${error.message}`);
  const found = (
    (data ?? []) as unknown as Array<
      NoticeRow & { canonical_ocid: string | null }
    >
  ).filter(namesRoofing);
  const opened = new Set<string>();
  const ocids = found.flatMap((r) => r.canonical_ocid ?? []);
  for (let i = 0; i < ocids.length; i += 100) {
    const { data: later, error: failed } = await getServiceSupabase()
      .from("opportunities")
      .select("canonical_ocid")
      .in("canonical_ocid", ocids.slice(i, i + 100))
      .in("procurement_stage", ["tender", "award"])
      .is("added_by_org_id", null);
    if (failed) throw new Error(`wider programmes: ${failed.message}`);
    for (const r of later ?? []) opened.add(r.canonical_ocid as string);
  }
  return found.filter((r) => !opened.has(r.canonical_ocid ?? ""));
}

/** Bigger building contracts won lately. */
async function buildingWins(now: Date): Promise<WinRow[]> {
  const { data, error } = await getServiceSupabase()
    .from("opportunities")
    .select(`${COLUMNS}, description`)
    .eq("procurement_stage", "award")
    .is("replaced_by", null)
    .is("added_by_org_id", null)
    .gte("published_at", since(now, WON_WITHIN_DAYS))
    .gte("value_amount", SMALLEST_WIN)
    .lte("value_amount", LARGEST_WIN)
    .ilike("cpv_search", "% 45%")
    .order("published_at", { ascending: false })
    .limit(1000);
  if (error) throw new Error(`building wins: ${error.message}`);
  return (data ?? []) as unknown as WinRow[];
}

async function roofingNotices(now: Date): Promise<NoticeRow[]> {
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
      .gte("published_at", since(now, LOOK_BACK_DAYS))
      .or(roofingFilter())
      .order("published_at", { ascending: false })
      .order("id")
      .range(rows.length, rows.length + PAGE - 1);
    if (error) throw new Error(`local buyers: ${error.message}`);
    rows.push(...((data ?? []) as unknown as NoticeRow[]));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}
