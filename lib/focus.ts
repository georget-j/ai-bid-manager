// The one trade the main site is built around. Everything for other trades,
// grants and investors lives under "Everything else" (components/nav-items.tsx).
//
// To lead with a different trade, change FOCUS_TRADE_ID and the words below,
// then reread the copy that names roofing: the home page, the help pages, the
// public pages and the roofing sample documents.

import { cpvPrefix } from "@/lib/procurement/cpv";
import { mentionsTerm, titleSearchTerms } from "@/lib/procurement/terms";
import { TRADES } from "@/lib/trades";

const FOCUS_TRADE_ID = "roofing";

export const FOCUS_TRADE = TRADES.find((t) => t.id === FOCUS_TRADE_ID)!;

/** "roofing" as in "roofing tenders". */
export const FOCUS_WORK = "roofing";

/** Which tenders to ask the database for. Any one part is enough. */
export interface TenderFilter {
  /** Filed under one of these codes. */
  cpvPrefixes: string[];
  /** One of these starts a word in the title or a lot's name. */
  titleTerms: string[];
  /** Filed under one of these wider codes, with roof work in the description. */
  described?: { cpvPrefixes: string[]; roofWork: string };
  /** See HERITAGE_RULE in lib/firm-jobs.ts. */
  heritage?: {
    cpvPrefixes: string[];
    title: string;
    description: string;
    roofWork: string;
  };
}

/**
 * Finds the trade's tenders: filed under its CPV codes, or named in the title,
 * because buyers often file trade work under a general code. The two codes in
 * `described` hold plenty of other work, so those need roof work in the
 * description too. Wider categories such as "Construction work" are left out, as
 * most of those aren't roofing.
 */
export const FOCUS_TENDER_FILTER: TenderFilter = {
  cpvPrefixes: FOCUS_TRADE.cpvCodes.map(cpvPrefix),
  titleTerms: titleSearchTerms(FOCUS_TRADE.keywords),
  described: {
    // "Roof works and other special trade work", and "Other building completion work".
    cpvPrefixes: ["45260", "45450"],
    // Means the same in JavaScript and in Postgres.
    roofWork:
      "\\broof(ing)? (cover|repair|replac|renew|work)" +
      "|\\b(replac|renew|repair|recover)[^.]{0,40} roof(s|ing)?\\b",
  },
};

const roofWork = new RegExp(FOCUS_TENDER_FILTER.described!.roofWork, "i");

/** Applies `described` the way the database does. */
export function describesRoofWork(tender: {
  description?: string | null;
  cpv_codes?: string[] | null;
}): boolean {
  return (
    roofWork.test(tender.description ?? "") &&
    (tender.cpv_codes ?? []).some((code) =>
      FOCUS_TENDER_FILTER.described!.cpvPrefixes.some((p) =>
        code.startsWith(p),
      ),
    )
  );
}

/** Does the firm do this trade? Going by the codes it picked. */
export function doesFocusTrade(firm: { cpv_codes: string[] }): boolean {
  return firm.cpv_codes.some((code) =>
    FOCUS_TENDER_FILTER.cpvPrefixes.some((p) => code.startsWith(p)),
  );
}

/** Why a tender is on the list when its title doesn't name the trade. */
export function focusNote(tender: {
  title: string;
  lot_titles?: string | null;
}): string | null {
  const names = (text: string) =>
    FOCUS_TENDER_FILTER.titleTerms.some((t) => mentionsTerm(text, t));
  if (names(tender.title)) return null;
  return names(tender.lot_titles ?? "")
    ? "Roofing is one part"
    : "May include roofing";
}
