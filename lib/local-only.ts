// Jobs only firms from one area can bid for. Since 2026 councils in England can
// keep smaller contracts for local firms, and the notice says so in a field of its
// own that is easy to miss.

import { regionOfPostcode, regionsNamedIn } from "@/lib/procurement/places";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRecord = Record<string, any>;

export interface LocalOnly {
  /** Where the firm has to be based, such as "Greater Manchester". */
  place: string;
  /** The buyer's own words, when the notice has them. */
  words: string | null;
}

const RULE =
  /\b(?:reserved?|based (?:in|within)|located (?:in|within)|outside (?:of )?th(?:is|e))\b/i;
const MAX_WORDS = 600;

/** The sentences that give the rule. The rest of the text is about other things. */
function ruleIn(text: string): string | null {
  const found = text
    .split(/\n+|(?<=[.!?])\s+(?=[A-Z])/)
    .map((s) => s.trim())
    .filter((s) => RULE.test(s))
    .join(" ");
  return found ? found.slice(0, MAX_WORDS) : null;
}

/** Null when anyone can bid. */
export function readLocalOnly(tender: AnyRecord): LocalOnly | null {
  const lots = (tender.lots ?? []) as AnyRecord[];
  const reserved = [tender, ...lots]
    .map((x) => x.otherRequirements?.reservedParticipationLocation)
    .filter(Boolean);
  if (reserved.length === 0) return null;
  const places = new Set(
    reserved.map((r) => r.description?.trim()).filter(Boolean),
  );
  const words = [tender, ...lots]
    .flatMap((x) => (x.selectionCriteria?.criteria ?? []) as AnyRecord[])
    .map((c) => (typeof c.description === "string" ? c.description : ""))
    .map(ruleIn)
    .find(Boolean);
  return {
    place: [...places].join(" or ") || "the buyer's area",
    words: words ?? null,
  };
}

/** "Only firms based in Leicestershire can bid." */
export function localOnlyText(place: string): string {
  return `Only firms based in ${place} can bid.`;
}

/**
 * Whether the firm is based there, as far as its postcode shows. "near" means the
 * same part of the country, which isn't proof. Null when it can't be said.
 */
export function isBasedNear(
  place: string,
  postcode: string | null | undefined,
): "near" | "far" | null {
  const firm = regionOfPostcode(postcode);
  const wanted = regionsNamedIn(place);
  if (!firm || wanted.length === 0) return null;
  return wanted.includes(firm) ? "near" : "far";
}
