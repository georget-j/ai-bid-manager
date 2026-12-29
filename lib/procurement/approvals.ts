// Manufacturer approvals a notice asks for in passing, such as "Bidders must be Bauder
// approved contractors". Read with rules, not the AI, so "Does it suit us?" is instant
// and works when the AI doesn't. It knows only the makers listed here and the ones the
// firm has typed in, and says nothing when the wording isn't plain.

import { checkMustHaves, type CheckedMustHave } from "@/lib/must-haves";
import type { OrganisationProfileRow } from "@/lib/procurement/types";
import { escapeRegExp } from "./terms";

/** Roofing makers known for approving installers. The longer name goes first. */
const MAKERS =
  "Alumasc|Alwitra|Axter|Bauder|Danosa|Euroclad|Fatra|Firestone|Garland|Hertalan|Icopal|IKO|Kemper|Kingspan|Langley|Moy|Polyroof|Protan|Proteus|Radmat|Redland|Renolit|Resitrix|Sarnafil|Sika|Soprema|Tremco|Triflex|Westwood".split(
    "|",
  );

const APPROVED = "(?:approved|accredited|certified|authorised|licensed)";
const APPROVAL = "(?:approval|accreditation|certification|approved status)";
const FIRM =
  "(?:contractor|sub-?contractor|installer|applicator|roofer|bidder|tenderer|supplier|company|companies|firm|partner)s?";
const JOIN =
  "(?:\\s*,\\s*(?:or\\s+|and\\s+)?|\\s*/\\s*|\\s+or\\s+|\\s+and\\s+)";

/** They want it, rather than like it, describe it or had it once. */
const WANTED =
  /\b(?:must|shall|will|should|only|requir\w*|need\w*|to be|essential|mandatory|invit\w*|seek\w*|hold)\b/i;
const NOT_WANTED =
  /\b(?:not (?:need|have|required|necessary|essential|a requirement)|needn[’']t|no requirement|prefer\w*|desirable|ideally|advantage\w*|beneficial|existing|previous\w*|originally|was|were)\b/i;
const CAN_GET_LATER =
  /\b(?:(?:willing|able|agree|prepared|working|commit\w*) (?:to|towards)\b.*\b(?:become|becoming|obtain|gain|get|achieve|approv\w*)|(?:before|prior to|by) (?:the )?(?:start|commencement|contract|award|works?))\b/i;

export interface AskedApproval {
  /** Any one of these makers will do. */
  makers: string[];
  orEquivalent: boolean;
  canGetLater: boolean;
}

function makerPattern(extra: string[]): string {
  const names = [...new Set([...extra, ...MAKERS])]
    .sort((a, b) => b.length - a.length)
    .map((n) => escapeRegExp(n).replace(/\s+/g, "\\s+"));
  return `\\b(?:${names.join("|")})\\b`;
}

/** What a notice says about whose approval a bidder needs. */
export function approvalsAsked(
  text: string,
  alsoKnown: string[] = [],
): AskedApproval[] {
  const maker = makerPattern(
    alsoKnown.map((n) => n.trim()).filter((n) => n.length >= 3),
  );
  // "Sika Sarnafil" is one maker, and either word finds it.
  const makers = `(${maker}(?:(?:${JOIN}|\\s+)${maker})*)`;
  const patterns = [
    // "a Bauder approved flat roofing contractor", "Bauder-approved installers"
    `${makers}[\\s-]+${APPROVED}\\s+(?:[\\w-]+\\s+){0,2}?${FIRM}\\b`,
    // "Bidders must be Bauder approved"
    `\\b${FIRM}\\s+(?:must|shall|should|will|need to|are required to)\\s+(?:all\\s+)?be\\s+(?:an?\\s+)?${makers}[\\s-]+${APPROVED}\\b`,
    // "contractors approved by Bauder", "must be approved to install Bauder systems"
    `\\b${FIRM}\\s+(?:(?:who|that|which|must|shall|should|will|need|to|be|are|is|an?|fully|currently)\\s+)*${APPROVED}\\s+(?:by|with|to (?:install|lay|fit|apply))\\s+(?:the\\s+)?${makers}`,
    // "must hold Bauder approval", "Bauder accreditation is required"
    `${makers}\\s+(?:installer\\s+|contractor\\s+)?${APPROVAL}\\b`,
  ].map((p) => new RegExp(p, "i"));

  const asked = new Map<string, AskedApproval>();
  for (const sentence of text.split(/(?<=[.!?;])\s+|\n+|\s[•|]\s/)) {
    if (!WANTED.test(sentence) || NOT_WANTED.test(sentence)) continue;
    const list = patterns
      .map((p) => p.exec(sentence)?.[1])
      .find((m) => m !== undefined);
    if (!list) continue;
    const names = [
      ...new Set(
        list
          .split(new RegExp(JOIN, "i"))
          .map((n) => n.trim().replace(/\s+/g, " "))
          .filter(Boolean),
      ),
    ];
    // "Bauder and IKO approved" wants both.
    const groups =
      /\sand\s/i.test(list) && !/\bor\b|\//i.test(list)
        ? names.map((n) => [n])
        : [names];
    for (const makersWanted of groups) {
      const key = makersWanted
        .map((n) => n.toLowerCase())
        .sort()
        .join("/");
      const same = asked.get(key);
      asked.set(key, {
        makers: same?.makers ?? makersWanted,
        orEquivalent:
          (same?.orEquivalent ?? false) ||
          /\b(?:equivalent|equal|similar)\b/i.test(sentence),
        canGetLater:
          (same?.canGetLater ?? false) || CAN_GET_LATER.test(sentence),
      });
    }
  }
  return [...asked.values()];
}

export interface CheckedApproval extends Pick<
  CheckedMustHave,
  "status" | "detail"
> {
  /** "Bauder or IKO approval", or "Bauder approval, or equivalent" */
  name: string;
}

/** Each approval the notice asks for, against the ones in My business. */
export function checkApprovals(
  text: string,
  firm: OrganisationProfileRow,
  when: { today: string; deadline: string | null },
): CheckedApproval[] {
  const known = (firm.manufacturer_approvals ?? []).map((a) => a.manufacturer);
  return approvalsAsked(text, known).flatMap((asked) => {
    const name = `${asked.makers.join(" or ")} approval${
      asked.orEquivalent ? ", or equivalent" : ""
    }`;
    const [checked] =
      checkMustHaves(
        [
          {
            id: "notice",
            must_haves: [
              {
                kind: "accreditation",
                amount: null,
                names: asked.makers,
                or_equivalent: asked.orEquivalent,
                can_get_later: asked.canGetLater,
                label: name,
              },
            ],
          },
        ],
        firm,
        when,
      ) ?? [];
    return checked
      ? [{ name, status: checked.status, detail: checked.detail }]
      : [];
  });
}
