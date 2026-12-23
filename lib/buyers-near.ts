// Who buys roofing, from the contracts they have already given out. Most smaller
// jobs are never advertised: the buyer asks firms it knows for a price. Seeing who
// buys nearby is how a roofer gets to be one of them.

import { FOCUS_TENDER_FILTER } from "@/lib/focus";
import { coreTitle } from "@/lib/procurement/duplicates";
import { isInPlaces, placeLabel } from "@/lib/procurement/places";
import { mentionsTerm } from "@/lib/procurement/terms";
import type { HowBought, OpportunityRow } from "@/lib/procurement/types";

/** Contracts shorter than this are one-off jobs, which won't come up again. */
const REPEATS_AFTER_DAYS = 300;
const DAY_MS = 86_400_000;

export type AwardRow = Pick<
  OpportunityRow,
  | "id"
  | "title"
  | "buyer_name"
  | "buyer_region"
  | "region"
  | "source_name"
  | "source_url"
  | "cpv_codes"
  | "lot_titles"
  | "value_amount"
  | "winners"
  | "how_bought"
  | "published_at"
  | "contract_start_at"
  | "contract_end_at"
>;

export interface BoughtJob {
  id: string;
  title: string;
  value: number | null;
  winners: string[];
  howBought: HowBought | null;
  /** ISO time. */
  published: string;
  /** When a contract that runs for a year or so ends, if that is still ahead. */
  runsUntil: string | null;
  noticeUrl: string | null;
  /** As published, for matching with the firm's areas. */
  region: string | null;
}

export interface LocalBuyer {
  name: string;
  place: string | null;
  scottish: boolean;
  /** Newest first. */
  jobs: BoughtJob[];
}

/**
 * Is it roofing work? The search also finds wider contracts where roofing is one
 * code of many, and buyers called "Rooftop Housing".
 */
export function isRoofingAward(
  a: Pick<AwardRow, "title" | "lot_titles" | "cpv_codes">,
): boolean {
  const text = `${a.title} | ${a.lot_titles ?? ""}`.replace(
    /\brooftops?\b/gi,
    "",
  );
  return (
    FOCUS_TENDER_FILTER.titleTerms.some((t) => mentionsTerm(text, t)) ||
    FOCUS_TENDER_FILTER.cpvPrefixes.some((p) => a.cpv_codes?.[0]?.startsWith(p))
  );
}

function toJob(a: AwardRow, now: Date): BoughtJob {
  const start = Date.parse(a.contract_start_at ?? "");
  const end = Date.parse(a.contract_end_at ?? "");
  const repeats =
    end > now.getTime() && end - start >= REPEATS_AFTER_DAYS * DAY_MS;
  return {
    id: a.id,
    title: a.title,
    value: Number(a.value_amount) || null,
    winners: a.winners ?? [],
    howBought: a.how_bought ?? null,
    published: a.published_at!,
    runsUntil: repeats ? a.contract_end_at : null,
    noticeUrl: a.source_url?.startsWith("https://") ? a.source_url : null,
    region: a.region ?? a.buyer_region,
  };
}

/** How much a row tells us, for choosing between two notices of one contract. */
const detail = (j: BoughtJob) =>
  Number(j.value !== null) +
  Number(j.winners.length > 0) +
  Number(!!j.howBought);

/** Buyers with the most roofing contracts first. */
export function groupByBuyer(rows: AwardRow[], now = new Date()): LocalBuyer[] {
  const buyers = new Map<
    string,
    LocalBuyer & { byTitle: Map<string, BoughtJob> }
  >();
  for (const row of rows) {
    const name = row.buyer_name?.trim();
    if (!name || !row.published_at || !isRoofingAward(row)) continue;
    const key = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
    let buyer = buyers.get(key);
    if (!buyer) {
      buyer = {
        name,
        place: null,
        scottish: false,
        jobs: [],
        byTitle: new Map(),
      };
      buyers.set(key, buyer);
    }
    // The same contract can be on two sites, or have a notice for each stage.
    const job = toJob(row, now);
    const title = coreTitle(row.title);
    const known = buyer.byTitle.get(title);
    if (!known || detail(job) > detail(known)) buyer.byTitle.set(title, job);
    buyer.place ??= placeLabel(row);
    buyer.scottish ||= isInPlaces(row, ["Scotland"]) === true;
  }
  return [...buyers.values()]
    .map(({ byTitle, ...buyer }) => ({
      ...buyer,
      jobs: [...byTitle.values()].sort((a, b) =>
        b.published.localeCompare(a.published),
      ),
    }))
    .sort(
      (a, b) =>
        b.jobs.length - a.jobs.length ||
        b.jobs[0].published.localeCompare(a.jobs[0].published),
    );
}

/**
 * The buyers with a contract in one of these places, with only those contracts.
 * Ones that don't say where they are appear only when no place is picked.
 */
export function buyersIn(buyers: LocalBuyer[], wanted: string[]): LocalBuyer[] {
  if (wanted.length === 0) return buyers;
  return buyers
    .map((b) => ({
      ...b,
      jobs: b.jobs.filter((j) => isInPlaces({ region: j.region }, wanted)),
    }))
    .filter((b) => b.jobs.length > 0)
    .sort((a, b) => b.jobs.length - a.jobs.length);
}
