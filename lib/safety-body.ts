// Who serious accidents are reported to. Great Britain and Northern Ireland have
// their own Health and Safety Executive, and their own rules on what to report.
//
// Our wording names the one in Great Britain. nameSafetyBody puts in the right one.
// Safe to import from both server and client code.

import { regionOfPostcode, regionsNamedIn } from "@/lib/procurement/places";
import type { OrganisationProfileRow } from "@/lib/procurement/types";

const GREAT_BRITAIN = "the Health and Safety Executive";
const NORTHERN_IRELAND = `${GREAT_BRITAIN} for Northern Ireland`;
const BOTH = `${GREAT_BRITAIN}, or the one for Northern Ireland`;

export type SafetyBody =
  typeof GREAT_BRITAIN | typeof NORTHERN_IRELAND | typeof BOTH;

const isNorthernIreland = (region: string) => region === "Northern Ireland";

/** For a firm: where it works, or its address when it hasn't said. */
export function firmSafetyBody(
  profile: Pick<
    OrganisationProfileRow,
    "regions" | "registered_address"
  > | null,
): SafetyBody {
  const picked = (profile?.regions ?? []).filter((r) => r.trim());
  if (picked.length > 0) {
    if (picked.every(isNorthernIreland)) return NORTHERN_IRELAND;
    return picked.some(isNorthernIreland) ? BOTH : GREAT_BRITAIN;
  }
  const home = regionOfPostcode(profile?.registered_address?.postcode);
  return home && isNorthernIreland(home) ? NORTHERN_IRELAND : GREAT_BRITAIN;
}

/** For one job: where it is, or the firm's when we can't tell. */
export function jobSafetyBody(
  place: string | null,
  profile: Parameters<typeof firmSafetyBody>[0],
): SafetyBody {
  const postcode = place?.match(/\bBT\d{1,2}\b/i)?.[0];
  const regions = postcode ? ["Northern Ireland"] : regionsNamedIn(place ?? "");
  if (regions.length === 0) return firmSafetyBody(profile);
  if (regions.every(isNorthernIreland)) return NORTHERN_IRELAND;
  return regions.some(isNorthernIreland) ? BOTH : GREAT_BRITAIN;
}

/** Our wording with the right body in it. */
export const nameSafetyBody = (text: string, body: SafetyBody): string =>
  text.replaceAll(GREAT_BRITAIN, body);
