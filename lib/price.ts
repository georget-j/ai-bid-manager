// The price: £20 a month for each company. One fee covers everyone in the firm
// and every tender, and nothing is taken from what a firm wins. Nothing here
// touches Stripe, so pages in the browser can use it. See lib/billing.ts.

/** Changing this affects new customers only. Existing ones keep their price. */
export const PRICE_PENCE = 2_000;

export const PRICE = `£${PRICE_PENCE / 100}`;

/** Where to send a firm that needs to pay, and where it goes back to after. */
export function billingPath(returnTo?: string): string {
  return returnTo
    ? `/billing?next=${encodeURIComponent(returnTo)}`
    : "/billing";
}

/** A path on this site, or null for anything that could lead elsewhere. */
export function safePath(value: unknown): string | null {
  if (typeof value !== "string" || !/^\/(?![/\\])/.test(value)) return null;
  const url = new URL(value, "http://site.invalid");
  return url.host === "site.invalid"
    ? url.pathname + url.search + url.hash
    : null;
}
