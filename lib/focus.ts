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
 * because buyers often file trade work under a general code. Wider categories
 * such as "Construction work" are left out, as most of those aren't roofing.
 */
export const FOCUS_TENDER_FILTER: TenderFilter = {
  cpvPrefixes: FOCUS_TRADE.cpvCodes.map(cpvPrefix),
  titleTerms: titleSearchTerms(FOCUS_TRADE.keywords),
};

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
