// Which tenders are new to someone. Kept free of the database so the rules can
// be tested on their own.

import { whyNot, type Firm } from "@/lib/firm-jobs";
import { isInPlaces } from "@/lib/procurement/places";
import type { OpportunityRow } from "@/lib/procurement/types";

const DAY_MS = 86_400_000;

/** Long enough to cover a source that was down, short enough to still be news. */
export const NEWS_DAYS = 14;

export type AlertTender = Pick<
  OpportunityRow,
  | "id"
  | "title"
  | "description"
  | "lot_titles"
  | "buyer_name"
  | "region"
  | "buyer_region"
  | "source_name"
  | "value_amount"
  | "contract_start_at"
  | "contract_end_at"
  | "local_only"
  | "framework_flag"
  | "deadline_at"
  | "published_at"
  | "created_at"
>;

/** An older notice about a tender, or another source's copy of it. */
export interface OtherNotice {
  id: string;
  replaced_by: string;
  procurement_stage: string;
  published_at: string | null;
  created_at: string;
}

export interface Subscriber {
  regions: string[];
  on_since: string;
  /** What the firm said on My business, or null if it hasn't. */
  firm: Firm | null;
}

/**
 * When a tender first appeared anywhere. A corrected notice carries today's date
 * though the tender is old, and re-reading a source stores old tenders today, so
 * neither date can be trusted alone. A planning notice doesn't count: the tender
 * that follows it is the news.
 */
export function firstAppeared(
  tender: Pick<AlertTender, "published_at" | "created_at">,
  others: OtherNotice[],
): number {
  const notices = [
    tender,
    ...others.filter((o) => o.procurement_stage === "tender"),
  ];
  return Math.min(
    ...notices
      .flatMap((n) => [n.published_at, n.created_at])
      .filter((d) => d !== null)
      .map((d) => Date.parse(d)),
  );
}

export function newTendersFor(
  subscriber: Subscriber,
  tenders: AlertTender[],
  others: OtherNotice[],
  alreadySent: Set<string>,
  now: Date,
): AlertTender[] {
  // Some sources give a date with no time, so count from the start of the day.
  const onSince = Date.parse(subscriber.on_since);
  const since = Math.max(
    onSince - (onSince % DAY_MS),
    now.getTime() - NEWS_DAYS * DAY_MS,
  );
  return tenders.filter((t) => {
    const same = others.filter((o) => o.replaced_by === t.id);
    if ([t, ...same].some((n) => alreadySent.has(n.id))) return false;
    if (firstAppeared(t, same) < since) return false;
    if (subscriber.firm && whyNot(t, subscriber.firm)) return false;
    // A tender that doesn't say where still goes out. Missing work is worse.
    return (
      subscriber.regions.length === 0 ||
      isInPlaces(t, subscriber.regions) !== false
    );
  });
}
