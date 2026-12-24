// Buildings that have just been given money for work on their roof. The money is
// announced before the job is, so a roofer who writes now can be asked to price it.

import { isInPlaces } from "@/lib/procurement/places";
import type { GrantListName, RepairGrant } from "./types";

const DAY_MS = 86_400_000;

/**
 * How long after the money the roof work can still be looking for a firm. Schools
 * hear in May and have to finish by the next March, so most sign a roofer that
 * summer. Older buildings take longer to get going.
 */
export const FRESH_DAYS: Record<GrantListName, number> = {
  "heritage-fund": 365,
  "school-condition": 120,
};

export type FundedBuilding = RepairGrant;

/** Newest first, without the ones whose work is probably under way. */
export function stillFresh<
  T extends Pick<RepairGrant, "list_name" | "awarded_on">,
>(grants: T[], now: Date): T[] {
  return grants
    .filter(
      (g) =>
        now.getTime() - Date.parse(g.awarded_on) <=
        FRESH_DAYS[g.list_name] * DAY_MS,
    )
    .sort((a, b) => b.awarded_on.localeCompare(a.awarded_on));
}

export function fundedIn(
  grants: FundedBuilding[],
  wanted: string[],
): FundedBuilding[] {
  if (wanted.length === 0) return grants;
  return grants.filter((g) => isInPlaces({ region: g.region }, wanted));
}
