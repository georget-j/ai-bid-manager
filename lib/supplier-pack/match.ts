// Compares what a supplier list asks for with what the firm has told us. It only
// ever says a firm has what a list asks for, never that it will get on: the buyer
// decides that, and most lists check more than their notice says.

import { daysUntil } from "@/lib/dates";
import type { Portal } from "@/lib/portals";
import { isInPlaces } from "@/lib/procurement/places";
import {
  normaliseInsurance,
  type InsuranceLine,
  type OrganisationProfileRow,
} from "@/lib/procurement/types";
import { EMPTY_PACK, type SupplierPack } from "./types";

/** "check" is when the firm has something close, but we can't tell if it's enough. */
export type AskStatus = "have" | "check" | "missing";

export interface Ask {
  id: string;
  label: string;
  status: AskStatus;
}

/** How a list looks for this firm, best first. */
export type Fit = "ready" | "gaps" | "unknown";

type Firm = { profile: OrganisationProfileRow | null; pack: SupplierPack };

const COVER: Record<string, { line: InsuranceLine; name: string }> = {
  "public-liability": {
    line: "public_liability",
    name: "Public liability insurance",
  },
  "employers-liability": {
    line: "employers_liability",
    name: "Employers’ liability insurance",
  },
  "professional-indemnity": {
    line: "professional_indemnity",
    name: "Professional indemnity insurance",
  },
};

const CONSTRUCTIONLINE = /\bconstructionline\b/i;

function credentials(profile: OrganisationProfileRow | null): string[] {
  return [
    ...(profile?.accreditations ?? []),
    ...(profile?.certifications ?? []),
    ...(profile?.memberships ?? []),
  ];
}

function hasOne(firm: Firm, pattern: RegExp): AskStatus {
  return credentials(firm.profile).some((c) => pattern.test(c))
    ? "have"
    : "missing";
}

/** A Constructionline entry with no level could be any level. */
function constructionline(firm: Firm, levels: RegExp): AskStatus {
  const held = credentials(firm.profile).filter((c) =>
    CONSTRUCTIONLINE.test(c),
  );
  if (held.some((c) => levels.test(c))) return "have";
  return held.some((c) => !/\b(associate|bronze|silver)\b/i.test(c))
    ? "check"
    : "missing";
}

const RULES: Record<
  string,
  { label: string; status: (firm: Firm) => AskStatus }
> = {
  iso9001: {
    label: "ISO 9001 (quality) or equivalent",
    status: (f) => hasOne(f, /\b(iso)?\s?9001\b/i),
  },
  iso14001: {
    label: "ISO 14001 (environment) or equivalent",
    status: (f) => hasOne(f, /\b(iso)?\s?14001\b/i),
  },
  ssip: {
    label: "A safety certificate such as CHAS or SafeContractor",
    // Every Constructionline level from Bronze up includes one.
    status: (f) =>
      hasOne(f, /\b(ssip|chas|safe\s?contractor|smas|acclaim)\b/i) === "have"
        ? "have"
        : constructionline(f, /\b(bronze|silver|gold|platinum)\b/i),
  },
  safecontractor: {
    label: "SafeContractor approval",
    status: (f) => hasOne(f, /\bsafe\s?contractor\b/i),
  },
  "constructionline-silver": {
    label: "Constructionline Silver or equivalent",
    status: (f) => constructionline(f, /\b(silver|gold|platinum)\b/i),
  },
  "constructionline-gold": {
    label: "Constructionline Gold",
    status: (f) => constructionline(f, /\b(gold|platinum)\b/i),
  },
  "past-jobs": {
    label: "Examples of past jobs",
    status: (f) => (f.pack.past_jobs.length > 0 ? "have" : "missing"),
  },
};

/** Null for a code we don't know. */
function readAsk(code: string, firm: Firm, now: Date): Ask | null {
  const rule = RULES[code];
  if (rule) return { id: code, label: rule.label, status: rule.status(firm) };

  const [kind, amount] = code.split(":");
  if (kind === "turnover" && amount) {
    const turnover = firm.profile?.annual_turnover;
    return {
      id: code,
      label: `Turnover of £${Number(amount) / 1_000_000} million a year`,
      status:
        turnover == null
          ? "check"
          : turnover >= Number(amount)
            ? "have"
            : "missing",
    };
  }
  const cover = COVER[kind];
  if (!cover) return null;
  const wanted = amount ? Number(amount) : 1;
  const held = normaliseInsurance(firm.profile?.insurance)?.[cover.line];
  const expired =
    held?.expires_at &&
    daysUntil(`${held.expires_at.slice(0, 10)}T23:59:59Z`, now) <= 0;
  return {
    id: code,
    label: amount
      ? `${cover.name} of £${wanted / 1_000_000} million`
      : cover.name,
    status:
      held?.amount && held.amount >= wanted && !expired ? "have" : "missing",
  };
}

export function isKnownAsk(code: string): boolean {
  return (
    readAsk(code, { profile: null, pack: EMPTY_PACK }, new Date()) !== null
  );
}

export interface MatchedList {
  list: Portal;
  asks: Ask[];
  fit: Fit;
}

export function matchList(
  list: Portal,
  firm: Firm,
  now = new Date(),
): MatchedList {
  const read = list.asks.map((code) => readAsk(code, firm, now));
  const asks = read.filter((a): a is Ask => a !== null);
  const fit: Fit =
    asks.length === 0 || read.includes(null)
      ? "unknown"
      : asks.every((a) => a.status === "have")
        ? "ready"
        : "gaps";
  return { list, asks, fit };
}

/** Closed by its buyer, or past its last day. */
export function isOpen(list: Portal, now = new Date()): boolean {
  return (
    list.is_open &&
    (!list.closes_on || new Date(`${list.closes_on}T23:59:59Z`) >= now)
  );
}

/** Leaves out only places we know are elsewhere. */
export function coversPlaces(
  places: { region: string | null; source_name?: string | null },
  wanted: string[],
): boolean {
  return wanted.length === 0 || isInPlaces(places, wanted) !== false;
}

const FIT_ORDER: Fit[] = ["ready", "gaps", "unknown"];

/** Ready first, then fewest gaps, then the ones whose rules we couldn't read. */
export function sortMatches(matches: MatchedList[]): MatchedList[] {
  const gaps = (m: MatchedList) =>
    m.asks.filter((a) => a.status !== "have").length;
  return [...matches].sort(
    (a, b) =>
      FIT_ORDER.indexOf(a.fit) - FIT_ORDER.indexOf(b.fit) || gaps(a) - gaps(b),
  );
}
