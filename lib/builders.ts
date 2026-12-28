// Builders who have just won a bigger job, such as a new school or a block of flats
// being done up. They often hand the roof to another firm, and that part is never
// advertised, so a roofer who writes soon after the win can be asked to price it.

import {
  buyerKey,
  isRoofingAward,
  noticeUrl,
  type AwardRow,
} from "@/lib/buyers-near";
import { coreTitle } from "@/lib/procurement/duplicates";
import { isInPlaces, placeLabel } from "@/lib/procurement/places";

/** Most builders have picked their roofer a few months after winning. */
export const WON_WITHIN_DAYS = 90;
/** Smaller jobs seldom need a separate roofer. */
export const SMALLEST_WIN = 250_000;
/** Anything larger is a national framework or a price for many years. */
export const LARGEST_WIN = 50_000_000;

/** Work that puts up a building or takes in the whole of one. */
const WHOLE_BUILDING =
  /\b(new[- ]?build|extension|refurb\w*|redevelop\w*|retrofit|restoration|remodelling|modular|decency|(building|construction) of (a |the )?(new |\d+ )?[^.]{0,30}(homes|houses|flats|dwellings|school|classrooms?|units|centre|hall|block)|(new|affordable|social|council) (homes|houses|housing|dwellings|flats|school|classrooms?)|housing (units|development)|design (and|&) (build|construction))\b/i;

/** Work with no roof in it, or none left for a roofer. */
const NO_ROOF =
  /\b(roads?|highways?|carriageway|resurfac\w*|traffic|footways?|bridges?|viaduct|tunnel|sewers?|drainage|flood|water|canal|lock gates?|landscap\w*|parks?|play ?(ground|area)s?|pitch(es)?|courts?|car park\w*|fit[- ]?out|interiors?|internal|basement|ceilings?|floor(s|ing)?|kitchens?|bathrooms?|toilets?|wet ?rooms?|changing rooms?|showers?|furniture|decorat\w*|painting|m&e|mep|mechanical|electrical|rewir\w*|power|lighting|lifts?|heating|boilers?|ventilation|windows?|doors?|fire|asbestos|demolition|voids?|empty homes|suites?|wards?|theatres?|consult\w*|architect\w*|pre-?construction|pcsa|pre-?development|surveys?|boreholes?|landfill|open space|busway|tram|supertram|re-?location|cath lab|lounge|framework|modification)\b/i;

const NOT_A_FIRM =
  /^(refer|please|see|withheld|not |n\/?a\b|various|multiple|this contract)/i;

export type WinRow = AwardRow & { description: string | null };

export interface BuilderWin {
  id: string;
  builder: string;
  title: string;
  buyer: string;
  place: string | null;
  scottish: boolean;
  value: number;
  noticeUrl: string | null;
  /** ISO time. */
  published: string;
  /** The notice itself talks about the roof. */
  namesRoof: boolean;
  /** As published, for matching with the firm's areas. */
  region: string | null;
}

export function mayNeedRoofer(
  row: Pick<WinRow, "title" | "description" | "lot_titles" | "cpv_codes">,
): boolean {
  // A roofing contract went to a roofer, and is under Buyers already.
  if (isRoofingAward(row)) return false;
  if (!row.cpv_codes?.[0]?.startsWith("45")) return false;
  // Descriptions run on into rules and other sites, so only the start counts.
  const about = `${row.title}. ${(row.description ?? "").slice(0, 300)}`;
  return WHOLE_BUILDING.test(about) && !NO_ROOF.test(row.title);
}

/** Newest first, one for each builder and job. */
export function recentWins(rows: WinRow[], now = new Date()): BuilderWin[] {
  const wins = new Map<string, BuilderWin>();
  for (const row of rows) {
    const value = Number(row.value_amount) || 0;
    const [builder, ...others] = row.winners ?? [];
    const age = now.getTime() - Date.parse(row.published_at ?? "");
    if (!builder?.trim() || others.length > 0 || NOT_A_FIRM.test(builder)) {
      continue;
    }
    if (!row.buyer_name || value < SMALLEST_WIN || value > LARGEST_WIN) {
      continue;
    }
    if (!(age <= WON_WITHIN_DAYS * 86_400_000) || !mayNeedRoofer(row)) continue;
    const key = `${buyerKey(builder)}|${coreTitle(row.title)}`;
    if ((wins.get(key)?.published ?? "") >= row.published_at!) continue;
    wins.set(key, {
      id: row.id,
      builder: builder.trim(),
      title: row.title.trim(),
      buyer: row.buyer_name.trim(),
      place: placeLabel(row),
      scottish: isInPlaces(row, ["Scotland"]) === true,
      value,
      noticeUrl: noticeUrl(row),
      published: row.published_at!,
      namesRoof: /\broof(s|ing)?\b/i.test(row.description ?? ""),
      region: row.region ?? row.buyer_region,
    });
  }
  return [...wins.values()].sort((a, b) =>
    b.published.localeCompare(a.published),
  );
}

export function winsIn(wins: BuilderWin[], wanted: string[]): BuilderWin[] {
  if (wanted.length === 0) return wins;
  return wins.filter((w) => isInPlaces({ region: w.region }, wanted));
}
