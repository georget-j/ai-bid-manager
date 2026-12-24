// What buyers' sites ask for when a firm signs up, from what it has told us.

import { FOCUS_TRADE } from "@/lib/focus";
import type { OrganisationProfileRow } from "@/lib/procurement/types";

export interface SignUpDetail {
  label: string;
  value: string;
}

/** Only what we know. The page links to the profile for the rest. */
export function signUpDetails(
  profile: OrganisationProfileRow | null,
): SignUpDetail[] {
  const a = profile?.registered_address;
  const all: Array<[string, string | number | null | undefined]> = [
    ["Business name", profile?.name],
    ["Company number", profile?.company_number],
    ["VAT number", profile?.vat_number],
    [
      "Address",
      [a?.line1, a?.line2, a?.city, a?.postcode].filter(Boolean).join(", "),
    ],
    ["Website", profile?.website],
    ["Number of staff", profile?.employee_count],
    [
      "Yearly turnover",
      profile?.annual_turnover &&
        `£${profile.annual_turnover.toLocaleString("en-GB")}`,
    ],
    ["Roofing category code (CPV)", FOCUS_TRADE.cpvCodes[0]],
  ];
  return all.flatMap(([label, value]) =>
    value ? [{ label, value: String(value) }] : [],
  );
}
