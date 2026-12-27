import type { InvestorEventRow } from "./types";

/** Where an event is, in one line. */
export function locationLine(
  ev: Pick<
    InvestorEventRow,
    "is_virtual" | "virtual_platform" | "venue_name" | "city" | "region"
  >,
): string {
  if (ev.is_virtual) {
    return ev.virtual_platform ? `Online · ${ev.virtual_platform}` : "Online";
  }
  // Organisers tag some UK events "Continental Europe". It's too wide to help
  // anyone find the place, so a venue goes without it.
  const region =
    ev.venue_name && /\beurope\b/i.test(ev.region ?? "") ? null : ev.region;
  return (
    [ev.venue_name, ev.city ?? region].filter(Boolean).join(", ") ||
    "Location to be confirmed"
  );
}
