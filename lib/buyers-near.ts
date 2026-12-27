// Who buys roofing, from the contracts they have already given out. Most smaller
// jobs are never advertised: the buyer asks firms it knows for a price. Seeing who
// buys nearby is how a roofer gets to be one of them.

import { FOCUS_TENDER_FILTER } from "@/lib/focus";
import { coreTitle } from "@/lib/procurement/duplicates";
import { isInPlaces, placeLabel } from "@/lib/procurement/places";
import { mentionsTerm } from "@/lib/procurement/terms";
import type { HowBought, OpportunityRow } from "@/lib/procurement/types";

/**
 * Work a buyer needs all the time. A single roof isn't bought again, however far
 * off its end date: that is often when the year for putting faults right is up.
 */
const ONGOING =
  /\b(framework|program(me)?|(term|measured) (service |maintenance )?contract|responsive|reactive|day.to.day|maintenance|cyclical|planned|ad.?hoc|annual|call.?off|year \d|20\d\d ?(-|–|\/|to) ?(20)?\d\d)\b/i;
const ONGOING_AFTER_DAYS = 300;
/** Longer than one roof takes, whatever it is called. */
const ALWAYS_ONGOING_AFTER_DAYS = 900;
const DAY_MS = 86_400_000;

export type AwardRow = Pick<
  OpportunityRow,
  | "id"
  | "title"
  | "buyer_name"
  | "buyer_region"
  | "region"
  | "source_name"
  | "source_notice_id"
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
  /** When a contract for ongoing work ends, if that is still ahead. */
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
    [
      ...FOCUS_TENDER_FILTER.cpvPrefixes,
      ...FOCUS_TENDER_FILTER.described!.cpvPrefixes,
    ].some((p) => a.cpv_codes?.[0]?.startsWith(p))
  );
}

/** One buyer, however its name is typed. */
export function buyerKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** When a contract for ongoing work ends. Null for a one-off job. */
export function contractEnds(
  a: Pick<AwardRow, "title" | "contract_start_at" | "contract_end_at">,
): string | null {
  const days =
    (Date.parse(a.contract_end_at ?? "") -
      Date.parse(a.contract_start_at ?? "")) /
    DAY_MS;
  const ongoing =
    days >= ALWAYS_ONGOING_AFTER_DAYS ||
    (days >= ONGOING_AFTER_DAYS && ONGOING.test(a.title));
  return ongoing ? a.contract_end_at : null;
}

/** The official notice. Most sources number their web pages the way we do. */
export function noticeUrl(
  a: Pick<AwardRow, "source_name" | "source_notice_id" | "source_url">,
): string | null {
  if (a.source_url?.startsWith("https://")) return a.source_url;
  const id = a.source_notice_id;
  if (a.source_name === "find-tender" && /^\d{6}-\d{4}$/.test(id)) {
    return `https://www.find-tender.service.gov.uk/Notice/${id}`;
  }
  if (
    a.source_name === "public-contracts-scotland" &&
    /^[A-Z]{3}\d+$/.test(id)
  ) {
    return `https://www.publiccontractsscotland.gov.uk/search/show/search_view.aspx?ID=${id}`;
  }
  const guid = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})-\d+$/.exec(id);
  if (a.source_name === "contracts-finder" && guid) {
    return `https://www.contractsfinder.service.gov.uk/Notice/${guid[1]}`;
  }
  return null;
}

function toJob(a: AwardRow, now: Date): BoughtJob {
  const ends = contractEnds(a);
  return {
    id: a.id,
    title: a.title,
    value: Number(a.value_amount) || null,
    winners: a.winners ?? [],
    howBought: a.how_bought ?? null,
    published: a.published_at!,
    runsUntil: ends && Date.parse(ends) > now.getTime() ? ends : null,
    noticeUrl: noticeUrl(a),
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
    const key = buyerKey(name);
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
