import { gzipSync } from "node:zlib";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hashPayload } from "@/lib/procurement/hash";

export const ARCHIVE_BUCKET = "source-archive";

/** Drops named contacts. Nothing in the app needs them. */
export function withoutContacts(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutContacts);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== "contactPoint")
        .map(([key, v]) => [key, withoutContacts(v)]),
    );
  }
  return value;
}

/**
 * Keeps the notices as they were published, one compressed file per page read, in
 * file storage. They cost about a fifth of their size there, and mean the database
 * can be rebuilt after a parser change without asking the sources again.
 */
export async function archiveNotices(
  supabase: SupabaseClient,
  source: string,
  fetchedAt: string,
  notices: unknown[],
): Promise<string | null> {
  if (notices.length === 0) return null;
  const lines = notices
    .map((n) => JSON.stringify(withoutContacts(n)))
    .join("\n");
  const day = fetchedAt.slice(0, 10).replaceAll("-", "/");
  // Named by content, so storing the same page twice doesn't take twice the space.
  const path = `${source}/${day}/${hashPayload(lines).slice(0, 16)}.jsonl.gz`;
  const { error } = await supabase.storage
    .from(ARCHIVE_BUCKET)
    .upload(path, gzipSync(lines), {
      contentType: "application/gzip",
      upsert: true,
    });
  return error ? error.message : null;
}
