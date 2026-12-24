import { getServiceSupabase } from "@/lib/supabase-service";

// Places to find work that the app doesn't search itself.
// These are links, not connectors: some need a login, some block automated
// reading, and some haven't given permission for it.
//
// They live in the manual_sources table. When you add or re-check one, open the
// page and set checked_on. The sources page lists those due a check. Supplier lists
// also keep themselves current: see lib/catalog/list-notices.ts and list-pages.ts.

export interface Portal {
  name: string;
  url: string;
  area: string;
  what: string;
  how: string;
  /** Entry rules we can check against the firm (lib/supplier-pack/match.ts).
   * Empty when we couldn't read them. */
  asks: string[];
  /** Anything else it asks for, in words. */
  needs: string | null;
  /** Null when we found none stated, which isn't the same as free. */
  fee: string | null;
  /** Region codes, such as "UKG, UKL". Null when not known. */
  places: string | null;
  closes_on: string | null;
  is_open: boolean;
  /** For a closed list: what is known about when it opens again. */
  opens_next: string | null;
  /** Where the facts above were read, and when. */
  source_url: string | null;
  checked_on: string;
  /** Added by the site from an official notice. Nobody has read it. */
  found_automatically: boolean;
  /** When a check found a change that the facts above may not include. */
  page_changed_on: string | null;
  /** Set when a closed list asked for firms again, with the notice that said so. */
  reopened_on: string | null;
  /** The last day of that round. Null when it has none. */
  round_closes_on: string | null;
  round_url: string | null;
}

const COLUMNS =
  "kind, name, url, area, what, how, asks, needs, fee, places, closes_on, " +
  "is_open, opens_next, source_url, checked_on, found_automatically, " +
  "page_changed_on, reopened_on, round_closes_on, round_url";

export async function listPortals(): Promise<{
  supplierLists: Portal[];
  portals: Portal[];
  /** The portals' oldest check, so the page never claims to be fresher than it is. */
  checkedOn: string;
}> {
  const { data, error } = await getServiceSupabase()
    .from("manual_sources")
    .select(COLUMNS)
    .order("position");
  if (error) throw new Error(`Failed to list portals: ${error.message}`);
  const rows = (data ?? []) as unknown as Array<Portal & { kind: string }>;
  const portals = rows.filter((r) => r.kind === "portal");
  return {
    supplierLists: rows.filter((r) => r.kind === "supplier-list"),
    portals,
    checkedOn: portals.map((r) => r.checked_on).sort()[0] ?? "",
  };
}

/** Lists that have ever opened again. isReopened says which still are. */
export async function listReopened(): Promise<Portal[]> {
  const { data, error } = await getServiceSupabase()
    .from("manual_sources")
    .select(COLUMNS)
    .eq("kind", "supplier-list")
    .not("reopened_on", "is", null)
    .order("reopened_on", { ascending: false });
  if (error) throw new Error(`Failed to list reopened: ${error.message}`);
  return (data ?? []) as unknown as Portal[];
}
