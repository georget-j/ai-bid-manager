// Looks at each funder's list once a week, and reads it when there is a new edition.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { SourceHealth } from "@/lib/catalog/health";
import { get } from "./fetch";
import { heritageFund } from "./heritage-fund";
import { schoolCondition } from "./school-condition";
import type { GrantList } from "./types";

const DAY_MS = 86_400_000;
const CHECK_EVERY_DAYS = 7;
const RETRY_AFTER_DAYS = 1;
const BATCH = 500;

export const GRANT_LISTS: GrantList[] = [heritageFund, schoolCondition];

interface ListRow {
  name: string;
  read_key: string | null;
  checked_at: string | null;
  tried_at: string | null;
  failures: number;
  last_error: string | null;
}

const nextLook = (row: ListRow) =>
  Date.parse(row.tried_at ?? "") +
  (row.failures > 0 ? RETRY_AFTER_DAYS : CHECK_EVERY_DAYS) * DAY_MS;

async function savedLists(supabase: SupabaseClient): Promise<ListRow[]> {
  const { data, error } = await supabase.from("repair_grant_lists").select("*");
  if (error) throw new Error(`repair grants: ${error.message}`);
  return data as ListRow[];
}

/** Returns what to remember about the files it read. */
async function readList(
  supabase: SupabaseClient,
  list: GrantList,
  lastKey: string | null,
  now: Date,
): Promise<string> {
  const files = await list.findFiles(now);
  const key = `v${list.version} ${files.map((f) => f.url).join(" ")}`;
  if (key === lastKey) return key;

  const grants = [];
  for (const file of files) {
    const res = await get(file.url);
    grants.push(...list.read(Buffer.from(await res.arrayBuffer()), file, now));
  }
  // Every edition has had some, so none means we misread it.
  if (grants.length === 0) throw new Error("No roof jobs found in the list");

  const rows = [
    ...new Map(
      grants.map((g) => [g.id, { ...g, updated_at: now.toISOString() }]),
    ).values(),
  ];
  for (let i = 0; i < rows.length; i += BATCH) {
    const { error } = await supabase
      .from("repair_grants")
      .upsert(rows.slice(i, i + BATCH));
    if (error) throw new Error(error.message);
  }
  // What the new edition no longer has was withdrawn, or is too old to matter.
  const { error } = await supabase
    .from("repair_grants")
    .delete()
    .eq("list_name", list.name)
    .lt("updated_at", now.toISOString());
  if (error) throw new Error(error.message);
  return key;
}

/** Look at the lists that are due. Returns how many were looked at. */
export async function syncRepairGrants(
  supabase: SupabaseClient,
  now = new Date(),
): Promise<number> {
  const saved = await savedLists(supabase);
  const due = GRANT_LISTS.filter((list) => {
    const row = saved.find((r) => r.name === list.name);
    return !row?.tried_at || nextLook(row) <= now.getTime();
  });
  for (const list of due) {
    const row = saved.find((r) => r.name === list.name);
    const tried = { name: list.name, tried_at: now.toISOString() };
    let result: Partial<ListRow>;
    try {
      result = {
        read_key: await readList(supabase, list, row?.read_key ?? null, now),
        checked_at: now.toISOString(),
        failures: 0,
        last_error: null,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[repair-grants] ${list.name}: ${message}`);
      result = { failures: (row?.failures ?? 0) + 1, last_error: message };
    }
    const { error } = await supabase
      .from("repair_grant_lists")
      .upsert({ ...tried, ...result });
    if (error) throw new Error(`repair grants: ${error.message}`);
  }
  return due.length;
}

/** For the sources page, beside the tender sources. */
export async function repairGrantHealth(
  supabase: SupabaseClient,
): Promise<SourceHealth[]> {
  const saved = await savedLists(supabase);
  return GRANT_LISTS.map((list) => {
    const row = saved.find((r) => r.name === list.name);
    return {
      name: list.name,
      display_name: list.displayName,
      cadence_minutes: CHECK_EVERY_DAYS * 24 * 60,
      complete_to: row?.checked_at ?? null,
      last_run_at: row?.tried_at ?? null,
      next_due_at: new Date(
        row?.tried_at ? nextLook(row) : Date.now(),
      ).toISOString(),
      catching_up: false,
      failures: row?.failures ?? 0,
      last_error: row?.last_error ?? null,
    };
  });
}
