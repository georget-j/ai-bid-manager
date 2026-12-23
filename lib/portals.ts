import { getServiceSupabase } from "@/lib/supabase-service";

// Places to find work that the app doesn't search itself, checked by hand.
// These are links, not connectors: some need a login, some block automated
// reading, and some haven't given permission for it.
//
// They live in the manual_sources table. When you add or re-check one, open the
// page and set checked_on. The sources page lists those due a check.

export interface Portal {
  name: string;
  url: string;
  area: string;
  what: string;
  how: string;
  /** Entry rules a firm must meet. Null until someone has read them. */
  needs: string | null;
  fee: string | null;
}

export async function listPortals(): Promise<{
  supplierLists: Portal[];
  portals: Portal[];
  /** The oldest check, so the page never claims to be fresher than it is. */
  checkedOn: string;
}> {
  const { data, error } = await getServiceSupabase()
    .from("manual_sources")
    .select("kind, name, url, area, what, how, needs, fee, checked_on")
    .order("position");
  if (error) throw new Error(`Failed to list portals: ${error.message}`);
  const rows = (data ?? []) as Array<
    Portal & { kind: string; checked_on: string }
  >;
  return {
    supplierLists: rows.filter((r) => r.kind === "supplier-list"),
    portals: rows.filter((r) => r.kind === "portal"),
    checkedOn: rows.map((r) => r.checked_on).sort()[0] ?? "",
  };
}
