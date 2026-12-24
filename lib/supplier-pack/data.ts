import { createHash } from "node:crypto";
import { brandTheme, readPng, type DocTheme } from "@/lib/brand";
import { getServiceSupabase } from "@/lib/supabase-service";
import { EMPTY_PACK, type PastJob, type SupplierPack } from "./types";

// Every query filters by org: the service role bypasses row-level security.

const COLUMNS = Object.keys(EMPTY_PACK).join(", ");

/**
 * Jobs saved before photos came along have no id. Theirs is worked out from what
 * they say, so it stays the same until the page next saves them, with it.
 */
export function withJobIds(jobs: PastJob[]): PastJob[] {
  const seen = new Set<string>();
  return jobs.map((job) => {
    if (job.id) return job;
    let id = "";
    for (let n = 0; !id || seen.has(id); n++) {
      id = createHash("sha1")
        .update(`${job.work}|${job.client}|${n}`)
        .digest("hex")
        .slice(0, 16);
    }
    seen.add(id);
    return { ...job, id };
  });
}

export async function getSupplierPack(orgId: string): Promise<SupplierPack> {
  const { data, error } = await getServiceSupabase()
    .from("supplier_packs")
    .select(COLUMNS)
    .eq("org_id", orgId)
    .maybeSingle();
  if (error) throw new Error(`Failed to load supplier pack: ${error.message}`);
  const pack = data as SupplierPack | null;
  return pack ? { ...pack, past_jobs: withJobIds(pack.past_jobs) } : EMPTY_PACK;
}

/** Saves only the fields given, and creates the row the first time. */
export async function saveSupplierPack(
  orgId: string,
  fields: Partial<SupplierPack> & { logo_png?: string | null },
): Promise<void> {
  const { error } = await getServiceSupabase()
    .from("supplier_packs")
    .upsert(
      { ...fields, org_id: orgId, updated_at: new Date().toISOString() },
      { onConflict: "org_id" },
    );
  if (error) throw new Error(`Failed to save supplier pack: ${error.message}`);
}

export async function getLogoPng(orgId: string): Promise<Buffer | null> {
  const { data, error } = await getServiceSupabase()
    .from("supplier_packs")
    .select("logo_png")
    .eq("org_id", orgId)
    .maybeSingle();
  if (error) throw new Error(`Failed to load logo: ${error.message}`);
  return data?.logo_png ? Buffer.from(data.logo_png, "base64") : null;
}

/** The firm's look for its Word files. */
export async function getDocTheme(orgId: string): Promise<DocTheme> {
  const [pack, png] = await Promise.all([
    getSupplierPack(orgId),
    getLogoPng(orgId),
  ]);
  return brandTheme(pack.brand_colour, png ? readPng(png) : null);
}
