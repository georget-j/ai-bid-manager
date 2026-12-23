// Which jobs to show one firm. Every list of jobs goes through this file, so Find
// work, Best for you, Home and the morning email agree with each other:
//
//   tenderFilterFor – what to ask the database for: roofing, plus church and listed
//                     building work for the firms that pick it
//   whyNot          – why a job the database found isn't for this firm
//
// "All open jobs" marks the jobs whyNot rules out. The others leave them out.

import { FOCUS_TENDER_FILTER, type TenderFilter } from "@/lib/focus";
import { cpvPrefix } from "@/lib/procurement/cpv";
import { mentionsTerm } from "@/lib/procurement/terms";
import type {
  OpportunityRow,
  OrganisationProfileRow,
} from "@/lib/procurement/types";

// ── Kinds of roof ─────────────────────────────────────────────────────────────

const FLAT = "Flat roofs";
const PITCHED = "Slate and tile roofs";
const HERITAGE = "Churches and listed buildings";

/** The choices on My business. Those picked are kept with the firm's services. */
export const ROOF_KINDS = [FLAT, PITCHED, HERITAGE];

export function pickedRoofKinds(services: string[]): string[] {
  const have = new Set(services.map((s) => s.toLowerCase()));
  return ROOF_KINDS.filter((k) => have.has(k.toLowerCase()));
}

export function toggleRoofKind(services: string[], kind: string): string[] {
  const without = services.filter(
    (s) => s.toLowerCase() !== kind.toLowerCase(),
  );
  return without.length < services.length ? without : [...services, kind];
}

const FLAT_WORDS =
  /\bflat[- ]roof|\bsingle[- ]ply|\bfelt\b|\b(epdm|grp|tpo)\b|\bliquid[- ]applied|\bbitum|\basphalt|\bgreen roof|\bbuilt[- ]up/i;
const PITCHED_WORDS =
  /(?<!\b(floor|wall|ceiling|carpet) )\b(re-?)?(slat|til)(es?|ed|ing)\b|\bpitched\b|\bthatch|\b(spire|steeple)s?\b/i;

/**
 * The one kind of roof a job is for, if its name says so and nothing in the
 * notice mentions the other. Most notices don't say, and those suit everyone.
 */
function onlyKindOf(job: Job): typeof FLAT | typeof PITCHED | null {
  const name = `${job.title} ${job.lot_titles ?? ""}`;
  const all = `${name} ${job.description ?? ""}`;
  if (
    PITCHED_WORDS.test(name) &&
    !FLAT_WORDS.test(all) &&
    !/\bflat\b/i.test(all)
  )
    return PITCHED;
  if (FLAT_WORDS.test(name) && !PITCHED_WORDS.test(all)) return FLAT;
  return null;
}

// ── Churches and listed buildings ─────────────────────────────────────────────

// Buyers often file roof repairs on these as work on the building, and don't say
// "roof" in the title. Written to mean the same in JavaScript and in Postgres.
const NOT_A_STREET =
  "(?! (street|st|road|rd|lane|avenue|close|court|hill|farm|of england))";
const HERITAGE_RULE = {
  /** Historical monuments, and buildings for worship. */
  cpvPrefixes: ["4521235", "4521236"],
  title: `\\b(church(es)?|chapel|cathedral|abbey|listed|heritage|historic|leadwork|lead works?)\\b${NOT_A_STREET}`,
  description:
    "\\bgrade (i|ii|1|2)\\b|\\blisted building|\\bleadwork|\\blead works?\\b|\\bhistoric building",
  /** Work on the roof, not just a mention of one, such as a flue through it. */
  roofWork:
    "\\broofing|\\bre-?roof|\\broof (repair|work|cover|renew|replac|til|slat)" +
    "|\\b(repair|renew|replac|recover)[^.]{0,40} roof" +
    "|\\bleadwork|\\blead works?\\b|\\bslat(es?|ing)\\b|\\bspire",
};

const heritageTitle = new RegExp(HERITAGE_RULE.title, "i");
const heritageDescription = new RegExp(HERITAGE_RULE.description, "i");
const roofWork = new RegExp(HERITAGE_RULE.roofWork, "i");

/** Applies HERITAGE_RULE the way the database does. */
export function isHeritageRoofWork(
  job: Pick<OpportunityRow, "title" | "description" | "cpv_codes">,
): boolean {
  const description = job.description ?? "";
  return (
    roofWork.test(description) &&
    (heritageTitle.test(job.title) ||
      heritageDescription.test(description) ||
      (job.cpv_codes ?? []).some((c) =>
        HERITAGE_RULE.cpvPrefixes.some((p) => cpvPrefix(c).startsWith(p)),
      ))
  );
}

type Services = Pick<OrganisationProfileRow, "services">;

export function doesHeritage(firm: Services | null | undefined): boolean {
  return !!firm && pickedRoofKinds(firm.services).includes(HERITAGE);
}

/** The jobs to ask the database for. */
export function tenderFilterFor(
  firm: Services | null | undefined,
): TenderFilter {
  return doesHeritage(firm)
    ? { ...FOCUS_TENDER_FILTER, heritage: HERITAGE_RULE }
    : FOCUS_TENDER_FILTER;
}

// ── Size ──────────────────────────────────────────────────────────────────────

/** Buyers who don't want to say put £0 or £1. */
const REAL_VALUE = 100;
const YEAR_MS = 365.25 * 86_400_000;

type Sized = Pick<
  OpportunityRow,
  | "value_amount"
  | "contract_start_at"
  | "contract_end_at"
  | "framework_flag"
  | "lot_titles"
>;

export interface JobSize {
  total: number;
  /** The total shared over the years it runs. The same as total for a year or less. */
  yearly: number;
  /** The total covers several jobs or firms, so it says little about one firm's part. */
  shared: boolean;
}

/** Null when the notice gives no real value. */
export function jobSize(job: Sized): JobSize | null {
  const total = Number(job.value_amount);
  if (!Number.isFinite(total) || total < REAL_VALUE) return null;
  const ms =
    Date.parse(job.contract_end_at ?? "") -
    Date.parse(job.contract_start_at ?? "");
  const years = Number.isFinite(ms) ? Math.max(1, ms / YEAR_MS) : 1;
  return {
    total,
    yearly: total / years,
    shared: !!job.framework_flag || !!job.lot_titles?.includes(" | "),
  };
}

// ── The rule ──────────────────────────────────────────────────────────────────

export type Job = Sized &
  Pick<OpportunityRow, "title" | "description" | "buyer_name">;

export type Firm = Services &
  Pick<
    OrganisationProfileRow,
    | "min_contract_value"
    | "max_contract_value"
    | "excluded_keywords"
    | "excluded_buyers"
  >;

/** The columns Firm needs. */
export const FIRM_COLUMNS =
  "org_id, services, min_contract_value, max_contract_value, excluded_keywords, excluded_buyers";

export interface Reason {
  about: "size" | "kind" | "word" | "buyer";
  /** A few words, to sit beside the job's name. */
  label: string;
}

/**
 * Why a job isn't for this firm, or null if it could be. It only rules out what
 * the notice makes plain. Where it doesn't say, the job stays: showing one job too
 * many costs a glance, and hiding one costs the work. Areas are checked
 * separately, by isInPlaces, because the morning email has its own.
 */
export function whyNot(job: Job, firm: Firm): Reason | null {
  const word = firm.excluded_keywords.find((w) => mentionsTerm(job.title, w));
  if (word) return { about: "word", label: `Says “${word.trim()}”` };

  const buyer = job.buyer_name?.toLowerCase();
  if (
    buyer &&
    firm.excluded_buyers.some(
      (b) => b.trim() && buyer.includes(b.trim().toLowerCase()),
    )
  )
    return { about: "buyer", label: "A buyer you leave out" };

  const size = jobSize(job);
  if (size) {
    const { min_contract_value: min, max_contract_value: max } = firm;
    if (min && size.total < min)
      return { about: "size", label: "Below your smallest job" };
    if (max && !size.shared && size.yearly > max)
      return { about: "size", label: "Above your biggest job" };
  }

  const kinds = pickedRoofKinds(firm.services);
  const only = onlyKindOf(job);
  if (only && !kinds.includes(only)) {
    if (only === PITCHED && kinds.includes(FLAT))
      return { about: "kind", label: "Slate or tile" };
    if (only === FLAT && kinds.includes(PITCHED))
      return { about: "kind", label: "Flat roof" };
  }
  return null;
}

/** Has the firm set anything that whyNot goes by? */
export function hasRules(firm: Firm): boolean {
  const kinds = pickedRoofKinds(firm.services);
  return !!(
    firm.min_contract_value ||
    firm.max_contract_value ||
    firm.excluded_keywords.length ||
    firm.excluded_buyers.length ||
    kinds.includes(FLAT) !== kinds.includes(PITCHED)
  );
}
