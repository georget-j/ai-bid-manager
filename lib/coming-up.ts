// Roofing jobs a buyer hasn't advertised yet: ones it has announced, and contracts
// that run out within a year and usually have to be bought again.

import {
  buyerKey,
  contractEnds,
  isRoofingAward,
  noticeUrl,
  type AwardRow,
} from "@/lib/buyers-near";
import { coreTitle } from "@/lib/procurement/duplicates";
import { isInPlaces, placeLabel } from "@/lib/procurement/places";

const DAY_MS = 86_400_000;
const ENDING_WITHIN_DAYS = 365;
/** With no dates on it, an old announcement has probably come to nothing. */
const UNDATED_FOR_DAYS = 180;
const ANNOUNCED_FOR_DAYS = 365;
/** How late a job can be to open before we stop expecting it. */
const OVERDUE_FOR_DAYS = 120;

export type NoticeRow = AwardRow & {
  procurement_stage: string;
  expected_at: string | null;
  description?: string | null;
};

export interface ComingJob {
  id: string;
  title: string;
  buyer: string;
  place: string | null;
  scottish: boolean;
  value: number | null;
  noticeUrl: string | null;
  /** As published, for matching with the firm's areas. */
  region: string | null;
  kind: "announced" | "ending";
  /** ISO times. */
  published: string;
  opens: string | null;
  starts: string | null;
  /** When the contract that is running now ends. */
  ends: string | null;
  heldBy: string[];
  /** Set when several contracts for the same work end between `ends` and this. */
  lastEnds?: string;
  /** Roofing is only part of it, such as a council's whole repairs programme. */
  wider?: boolean;
}

/** Advice or teaching about roofs rather than work on one. */
const NOT_WORK =
  /\b(consultan\w*|surveys?|surveying|design services|training|education)\b/i;

/**
 * An announced programme of building or repair work that names roofing as part of
 * it. Demolition notices name roofs too, as rubble.
 */
export function namesRoofing(
  row: Pick<NoticeRow, "cpv_codes" | "description">,
): boolean {
  const code = row.cpv_codes?.[0] ?? "";
  return (
    /^(45(?!11)|507)/.test(code) &&
    /\broofing\b|\broofs?\b[^.]{0,30}\b(repair|replace|renew)|\b(repair|replac|renew)[^.]{0,30}\broofs?\b/i.test(
      row.description ?? "",
    )
  );
}

function announced(row: NoticeRow, now: number): boolean {
  const age = now - Date.parse(row.published_at!);
  const starts = Date.parse(row.contract_start_at ?? "");
  if (starts < now || age > ANNOUNCED_FOR_DAYS * DAY_MS) return false;
  if (starts) return true;
  return row.expected_at
    ? now - Date.parse(row.expected_at) <= OVERDUE_FOR_DAYS * DAY_MS
    : age <= UNDATED_FOR_DAYS * DAY_MS;
}

function ending(row: NoticeRow, now: number): boolean {
  const ends = Date.parse(contractEnds(row) ?? "");
  return ends > now && ends - now <= ENDING_WITHIN_DAYS * DAY_MS;
}

/** Soonest to open, start or end first. Ones with no date still ahead come last. */
export function comingUp(rows: NoticeRow[], now = new Date()): ComingJob[] {
  const time = now.getTime();
  // The newest notice about a job says where it has got to.
  const newest = new Map<string, NoticeRow>();
  for (const row of rows) {
    if (!row.buyer_name?.trim() || !row.published_at) continue;
    if (NOT_WORK.test(row.title)) continue;
    const wider = row.procurement_stage === "planning" && namesRoofing(row);
    if (!isRoofingAward(row) && !wider) continue;
    const key = `${buyerKey(row.buyer_name)}|${coreTitle(row.title)}`;
    const known = newest.get(key);
    if (!known || row.published_at > known.published_at!) newest.set(key, row);
  }

  const jobs = [...newest.values()].flatMap((row): ComingJob[] => {
    const kind =
      row.procurement_stage === "planning" && announced(row, time)
        ? "announced"
        : row.procurement_stage === "award" && ending(row, time)
          ? "ending"
          : null;
    if (!kind) return [];
    return [
      {
        id: row.id,
        title: row.title.trim(),
        buyer: row.buyer_name!.trim(),
        place: placeLabel(row),
        scottish: isInPlaces(row, ["Scotland"]) === true,
        value: Number(row.value_amount) || null,
        noticeUrl: noticeUrl(row),
        region: row.region ?? row.buyer_region,
        kind,
        published: row.published_at!,
        opens: kind === "announced" ? row.expected_at : null,
        starts: kind === "announced" ? row.contract_start_at : null,
        ends: kind === "ending" ? row.contract_end_at : null,
        heldBy: kind === "ending" ? (row.winners ?? []) : [],
        ...(!isRoofingAward(row) && { wider: true }),
      },
    ];
  });
  return soonestFirst(jobs, now);
}

export function soonestFirst(jobs: ComingJob[], now: Date): ComingJob[] {
  const when = (j: ComingJob) =>
    [j.opens, j.ends, j.starts]
      .map((d) => Date.parse(d ?? ""))
      .find((t) => t > now.getTime()) ?? Infinity;
  return [...jobs].sort(
    (a, b) =>
      (when(a) === when(b) ? 0 : when(a) - when(b)) ||
      b.published.localeCompare(a.published),
  );
}

export function comingUpIn(jobs: ComingJob[], wanted: string[]): ComingJob[] {
  if (wanted.length === 0) return jobs;
  return jobs.filter((j) => isInPlaces({ region: j.region }, wanted));
}
