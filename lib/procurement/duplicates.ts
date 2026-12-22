import type { SupabaseClient } from "@supabase/supabase-js";
import type { NormalizedOpportunity } from "./types";

// Councils that use ProContract usually publish the same tender on Find a Tender
// or Contracts Finder as well, with no shared reference. These rules find that
// copy. They lean towards showing a tender twice over hiding a different one.

const DAY_MS = 24 * 60 * 60 * 1000;

function words(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * The title without what differs between portals: a reference in front, such as
 * "GMCA 2226" or "6376 -", and the title repeated in brackets at the end.
 */
export function coreTitle(title: string): string {
  const unrepeated = title.replace(/\s+\(.*$/, (tail) =>
    words(title.slice(0, title.length - tail.length)).startsWith(
      words(tail).slice(0, 15),
    )
      ? ""
      : tail,
  );
  const stripped = unrepeated.replace(
    /^\s*(?:[A-Z]{2,}\s+)?[A-Z/.-]*\d[\w/.-]*(?:\s*[-–:]\s*|\s+)/,
    "",
  );
  return words(stripped) || words(title);
}

const COMMON_BUYER_WORDS = new Set(
  "the of and for council borough city county district metropolitan royal limited ltd authority group combined".split(
    " ",
  ),
);

function sameBuyer(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const distinct = (name: string) =>
    words(name)
      .split(" ")
      .filter((w) => !COMMON_BUYER_WORDS.has(w));
  const other = new Set(distinct(b));
  return distinct(a).some((w) => other.has(w));
}

export interface ListedOpportunity {
  title: string;
  buyer_name: string | null;
  deadline_at: string | null;
  procurement_stage: string;
}

export function isSameTender(
  opp: NormalizedOpportunity,
  other: ListedOpportunity,
): boolean {
  if (other.procurement_stage !== opp.procurementStage) return false;
  if (!sameBuyer(opp.buyerName ?? null, other.buyer_name)) return false;
  // The same buyer can run two tenders with one name, for example each year.
  if (!opp.deadlineAt || !other.deadline_at) return false;
  const gap = Math.abs(
    Date.parse(opp.deadlineAt) - Date.parse(other.deadline_at),
  );
  if (gap > 2 * DAY_MS) return false;
  const a = coreTitle(opp.title);
  const b = coreTitle(other.title);
  return (
    a === b ||
    (a.length >= 12 && b.includes(a)) ||
    (b.length >= 12 && a.includes(b))
  );
}

/** Drops tenders that another source already lists. */
export async function dropAlreadyListed(
  supabase: SupabaseClient,
  opps: NormalizedOpportunity[],
): Promise<NormalizedOpportunity[]> {
  const dated = opps.filter((o) => o.deadlineAt);
  if (dated.length === 0) return opps;

  const deadlines = dated.map((o) => Date.parse(o.deadlineAt!));
  const listed: ListedOpportunity[] = [];
  // A few hundred tenders share a month of deadlines, so compare them in memory.
  const PAGE = 1000;
  for (let start = 0; ; start += PAGE) {
    const { data, error } = await supabase
      .from("opportunities")
      .select("title, buyer_name, deadline_at, procurement_stage")
      .neq("source_name", opps[0].sourceName)
      .gte(
        "deadline_at",
        new Date(Math.min(...deadlines) - 2 * DAY_MS).toISOString(),
      )
      .lte(
        "deadline_at",
        new Date(Math.max(...deadlines) + 2 * DAY_MS).toISOString(),
      )
      .order("id")
      .range(start, start + PAGE - 1);
    // Without the comparison, showing a tender twice is the safer mistake.
    if (error) {
      console.error(`[duplicates] ${error.message}`);
      return opps;
    }
    listed.push(...((data ?? []) as ListedOpportunity[]));
    if (!data || data.length < PAGE) break;
  }
  return opps.filter((o) => !listed.some((l) => isSameTender(o, l)));
}
