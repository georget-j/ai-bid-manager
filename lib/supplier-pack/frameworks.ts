// Frameworks with roofing in them that are taking bids now, or are announced.
// Unlike the standing lists in lib/portals.ts, these come from the tenders we
// already collect, so new ones appear without anyone adding them.

import { FOCUS_TENDER_FILTER } from "@/lib/focus";
import { listOpportunities } from "@/lib/procurement/data";
import { placeLabel } from "@/lib/procurement/places";
import type { OpportunityRow } from "@/lib/procurement/types";

export interface OpenFramework {
  id: string;
  /** The number of the official notice. */
  notice_id: string;
  title: string;
  buyer: string | null;
  place: string | null;
  /** As published, for matching with the firm's areas. */
  region: string | null;
  source_name: string;
  /** Null for one that is only announced, unless the buyer gave a date. */
  deadline: string | null;
  announced: boolean;
}

const FRAMEWORK =
  /\b(framework|panel|dynamic (market|purchasing)|approved (list|contractors?))\b/i;

/** An announcement older than this has usually been replaced or dropped. */
const ANNOUNCED_FOR_DAYS = 365;

export function pickFrameworks(
  tenders: OpportunityRow[],
  now = new Date(),
): OpenFramework[] {
  const seen = new Set<string>();
  const oldest = now.getTime() - ANNOUNCED_FOR_DAYS * 86_400_000;
  return tenders
    .filter((t) => t.framework_flag || FRAMEWORK.test(t.title))
    .filter((t) =>
      t.status === "planned"
        ? new Date(t.published_at ?? 0).getTime() >= oldest
        : // Without a closing date we can't say it's still open.
          t.deadline_at !== null && new Date(t.deadline_at) > now,
    )
    .filter((t) => {
      // Buyers sometimes publish the same one twice.
      const key = `${t.title}|${t.buyer_name}`.toLowerCase();
      return !seen.has(key) && seen.add(key);
    })
    .map((t) => ({
      id: t.id,
      notice_id: t.source_notice_id,
      title: t.title,
      buyer: t.buyer_name,
      place: placeLabel(t),
      region: t.region ?? t.buyer_region,
      source_name: t.source_name,
      deadline: t.deadline_at,
      announced: t.status === "planned",
    }));
}

/** Null when the tenders couldn't be read, so the rest of the page still works. */
export async function listFrameworks(): Promise<OpenFramework[] | null> {
  // Only where roofing is named. A roofing code alone is often on work with no
  // roofing in it. Many buyers list a framework's lots only in its description.
  const named = [
    {
      anyOf: { cpvPrefixes: [], titleTerms: FOCUS_TENDER_FILTER.titleTerms },
    },
    { frameworkAbout: "roofing" },
  ];
  try {
    const found = await Promise.all(
      ["active", "planned"].flatMap((status) =>
        named.map((by) =>
          listOpportunities({ ...by, status, deadline: "open", limit: 200 }),
        ),
      ),
    );
    return pickFrameworks(found.flatMap((f) => f.opportunities)).sort(
      // Soonest deadline first, then those with no date yet.
      (a, b) =>
        Number(a.announced) - Number(b.announced) ||
        (a.deadline ?? "9").localeCompare(b.deadline ?? "9"),
    );
  } catch (error) {
    console.error(error);
    return null;
  }
}
