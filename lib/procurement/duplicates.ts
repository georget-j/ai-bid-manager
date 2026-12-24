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
  opp: Pick<NormalizedOpportunity, "title" | "buyerName" | "deadlineAt"> & {
    procurementStage: string;
  },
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
      .is("added_by_org_id", null)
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

// Where a tender appears on several sources, the first of these is the one shown.
const PREFERRED: string[] = [
  "find-tender",
  "public-contracts-scotland",
  "sell2wales",
  "contracts-finder",
  "procontract",
];

export interface LiveNotice extends ListedOpportunity {
  id: string;
  source_name: string;
  replaced_by: string | null;
}

/** For each notice that repeats a preferred source's tender, the one to show. */
export function findCopies(notices: LiveNotice[]): Map<string, string> {
  const rank = (n: LiveNotice) => {
    const i = PREFERRED.indexOf(n.source_name);
    return i < 0 ? PREFERRED.length : i;
  };
  const day = (n: LiveNotice) =>
    Math.floor(Date.parse(n.deadline_at ?? "") / DAY_MS);

  const originals = new Map<number, LiveNotice[]>();
  const copies = new Map<string, string>();
  for (const n of [...notices].sort((a, b) => rank(a) - rank(b))) {
    if (!n.deadline_at) continue;
    let original: LiveNotice | undefined;
    for (let d = day(n) - 2; d <= day(n) + 2 && !original; d++) {
      original = originals
        .get(d)
        ?.find(
          (o) =>
            o.source_name !== n.source_name &&
            isSameTender(
              {
                title: n.title,
                buyerName: n.buyer_name,
                deadlineAt: n.deadline_at,
                procurementStage: n.procurement_stage,
              },
              o,
            ),
        );
    }
    if (original) copies.set(n.id, original.id);
    else originals.set(day(n), [...(originals.get(day(n)) ?? []), n]);
  }
  return copies;
}

/**
 * Compare every live tender with the other sources and mark the copies. It looks
 * at all of them each time, so it doesn't matter which source published first, and
 * a copy is shown again if the original goes away. Returns how many rows changed.
 */
export async function markDuplicates(
  supabase: SupabaseClient,
): Promise<number> {
  const live: LiveNotice[] = [];
  const PAGE = 1000;
  for (let start = 0; ; start += PAGE) {
    const { data, error } = await supabase
      .from("opportunities")
      .select(
        "id, source_name, title, buyer_name, deadline_at, procurement_stage, replaced_by",
      )
      .in("status", ["active", "planned"])
      .is("added_by_org_id", null)
      .gt("deadline_at", new Date().toISOString())
      .or("replaced_by.is.null,replaced_reason.eq.duplicate")
      .order("id")
      .range(start, start + PAGE - 1);
    if (error) throw new Error(`duplicates: ${error.message}`);
    live.push(...((data ?? []) as LiveNotice[]));
    if (!data || data.length < PAGE) break;
  }

  const copies = findCopies(live);
  const changed = live.filter((n) => (copies.get(n.id) ?? null) !== n.replaced_by);
  for (const n of changed) {
    const original = copies.get(n.id) ?? null;
    const { error } = await supabase
      .from("opportunities")
      .update({
        replaced_by: original,
        replaced_reason: original && "duplicate",
      })
      .eq("id", n.id);
    if (error) throw new Error(`duplicates: ${error.message}`);
  }
  return changed.length;
}
