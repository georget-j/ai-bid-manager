import { getServiceSupabase } from "@/lib/supabase-service";
import { hashPayload } from "./hash";
import { matchAlertsForOpportunities } from "./alerts";
import { dropAlreadyListed } from "./duplicates";
import type {
  ProcurementSourceConnector,
  NormalizedOpportunity,
  SourceRow,
} from "./types";

export interface SyncResult {
  source: string;
  fetched: number;
  pages: number;
  rawStored: number;
  duplicatesSkipped: number;
  opportunitiesUpserted: number;
  opportunitiesErrored: number;
  errors: string[];
  hasMore: boolean;
  nextCursor: string | null;
}

const LOOKBACK_HOURS = Number(
  process.env.PROCUREMENT_SYNC_LOOKBACK_HOURS ?? "24",
);
const SYNC_LIMIT = Number(process.env.PROCUREMENT_SYNC_LIMIT ?? "100");
// Max pages per syncSource call — prevents runaway fetches / Vercel timeouts
const MAX_PAGES = Number(process.env.PROCUREMENT_MAX_PAGES ?? "20");
// Safety overlap subtracted from last_successful_sync_at so notices published right at
// a window boundary (or during a partially-failed run) are never skipped. Dedup makes
// re-fetching the overlap harmless. Default 24h to match the once-daily cron cadence:
// even a fully-missed run is recovered next time (`from` anchors to the last SUCCESS).
const OVERLAP_MINUTES = Number(
  process.env.PROCUREMENT_SYNC_OVERLAP_MINUTES ?? "1440",
);

export async function syncSource(
  connector: ProcurementSourceConnector,
  options: {
    fromDate?: Date;
    toDate?: Date;
    orgId?: string;
    /**
     * When true the function will NOT update last_successful_sync_at or
     * last_cursor on the source row. Use for historical backfills so that
     * the routine daily-sync state is not clobbered.
     */
    backfill?: boolean;
    /** Explicit starting cursor — overrides stored cursor. Used by backfill. */
    cursor?: string | null;
    /** Max pages to fetch in this call (default MAX_PAGES). Set to 1 for backfill. */
    maxPages?: number;
    /**
     * Soft wall-clock budget (ms). When exceeded mid-window the loop stops and
     * persists the cursor so the next run resumes — lets a higher page cap run
     * safely under the serverless timeout.
     */
    timeBudgetMs?: number;
  } = {},
): Promise<SyncResult> {
  const supabase = getServiceSupabase();
  const startedAt = Date.now();
  const errors: string[] = [];
  let rawStored = 0;
  let duplicatesSkipped = 0;
  let opportunitiesUpserted = 0;
  let opportunitiesErrored = 0;
  let normalizeErrors = 0;
  let totalFetched = 0;
  let totalPages = 0;
  const upsertedIds: string[] = [];

  const { data: sourceRow } = await supabase
    .from("sources")
    .select("*")
    .eq("name", connector.sourceName)
    .single();

  const now = new Date();
  const from =
    options.fromDate ??
    (sourceRow?.last_successful_sync_at
      ? new Date(
          new Date(sourceRow.last_successful_sync_at).getTime() -
            OVERLAP_MINUTES * 60 * 1000,
        )
      : new Date(now.getTime() - LOOKBACK_HOURS * 60 * 60 * 1000));
  const to = options.toDate ?? now;

  // For explicit date ranges (backfills) always start at offset 0 unless an
  // explicit cursor is provided. For incremental syncs, continue from the DB.
  const startCursor: string | null =
    options.cursor !== undefined
      ? (options.cursor ?? null)
      : options.fromDate
        ? null
        : (sourceRow?.last_cursor ?? null);

  const pageLimit = options.maxPages ?? MAX_PAGES;
  let currentCursor = startCursor;
  let hasMoreAfterCap = false;

  // Paginate until exhausted or page limit reached
  while (totalPages < pageLimit) {
    let fetchResult;
    try {
      fetchResult = await connector.fetchSince({
        from,
        to,
        cursor: currentCursor,
        limit: SYNC_LIMIT,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (totalPages === 0) {
        // A backfill blip must NOT clobber the forward-sync status (it runs
        // against old windows and is best-effort). For a forward page-0 failure
        // we record the error AND clear any stored cursor, so a poisoned/expired
        // cursor can't wedge the source — the next run restarts from the date
        // window, which dedup makes idempotent.
        if (!options.backfill) {
          await updateSourceError(supabase, connector.sourceName, msg);
        }
        return {
          source: connector.sourceName,
          fetched: 0,
          pages: 0,
          rawStored: 0,
          duplicatesSkipped: 0,
          opportunitiesUpserted: 0,
          opportunitiesErrored: 0,
          errors: [msg],
          hasMore: false,
          nextCursor: null,
        };
      }
      errors.push(`page ${totalPages + 1} fetch: ${msg}`);
      break;
    }

    const { rawItems, hasMore } = fetchResult;
    const nextPageCursor: string | null = fetchResult.nextCursor ?? null;
    totalFetched += rawItems.length;
    totalPages++;

    // ── Bulk page processing ────────────────────────────────────────────────
    // Dedup against already-stored content hashes (chunked .in() to bound the
    // query-string size), then bulk-insert raw_notices + bulk-upsert
    // opportunities — a handful of DB round-trips per page instead of ~2 per
    // notice. Skipping already-seen hashes also keeps alert matching from
    // re-firing on unchanged notices.
    const seenInPage = new Set<string>();
    const pageItems: Array<{ raw: unknown; hash: string; noticeId: string }> =
      [];
    for (const raw of rawItems) {
      const hash = hashPayload(raw);
      if (seenInPage.has(hash)) continue; // identical payload twice in one page
      seenInPage.add(hash);
      pageItems.push({ raw, hash, noticeId: extractSourceId(raw) ?? hash });
    }

    const existingHashes = new Set<string>();
    for (const group of chunk(
      pageItems.map((i) => i.hash),
      100,
    )) {
      const { data: rows } = await supabase
        .from("raw_notices")
        .select("content_hash")
        .eq("source_name", connector.sourceName)
        .in("content_hash", group);
      for (const row of rows ?? []) existingHashes.add(row.content_hash);
    }

    const freshItems = pageItems.filter((i) => !existingHashes.has(i.hash));
    duplicatesSkipped += pageItems.length - freshItems.length;

    if (freshItems.length > 0) {
      const rawRows = freshItems.map((i) => ({
        source_name: connector.sourceName,
        source_notice_id: i.noticeId,
        ocid: extractOcid(i.raw),
        // Compact catalog mode: keep the hash for deduplication, not another
        // full copy of the public notice alongside the normalized opportunity.
        raw_payload: {},
        content_hash: i.hash,
        fetched_at: fetchResult.fetchedAt,
        parser_version: "1",
      }));
      const { error: rawErr } = await supabase
        .from("raw_notices")
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .upsert(rawRows as any, {
          onConflict: "source_name,source_notice_id,content_hash",
          ignoreDuplicates: true,
        });
      if (rawErr) errors.push(`raw_notices: ${rawErr.message}`);
      else rawStored += freshItems.length;

      const normResults = await Promise.allSettled(
        freshItems.map((i) => connector.normalize(i.raw)),
      );
      // Dedupe by (source_name, source_notice_id) so a single bulk upsert never
      // tries to touch the same conflict target twice (Postgres errors on that).
      const oppByKey = new Map<string, NormalizedOpportunity>();
      for (const res of normResults) {
        if (res.status === "rejected") {
          normalizeErrors++;
          errors.push(`normalize: ${String(res.reason)}`);
          continue;
        }
        for (const opp of res.value) {
          oppByKey.set(`${opp.sourceName}|${opp.sourceNoticeId}`, opp);
        }
      }
      const opps = connector.overlapsNational
        ? await dropAlreadyListed(supabase, [...oppByKey.values()])
        : [...oppByKey.values()];
      const oppRows = opps.map(toOpportunityRow);

      if (oppRows.length > 0) {
        // ignoreDuplicates:false so incremental syncs keep existing
        // opportunities fresh (status/award updates); .select() returns the
        // upserted ids for alert matching.
        const { data: upData, error: oppErr } = await supabase
          .from("opportunities")
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .upsert(oppRows as any, {
            onConflict: "source_name,source_notice_id",
            ignoreDuplicates: false,
          })
          .select("id");
        if (oppErr) {
          errors.push(`opportunities: ${oppErr.message}`);
          opportunitiesErrored += oppRows.length;
        } else {
          opportunitiesUpserted += oppRows.length;
          for (const row of upData ?? []) {
            if (row?.id) upsertedIds.push(row.id);
          }
        }
      }
    }

    // Advance cursor for next page
    currentCursor = nextPageCursor;

    if (!hasMore || !currentCursor) {
      // All pages consumed
      break;
    }

    if (totalPages >= pageLimit) {
      // Hit the cap — signal caller that there is still more
      hasMoreAfterCap = true;
      break;
    }

    if (options.timeBudgetMs && Date.now() - startedAt > options.timeBudgetMs) {
      // Out of wall-clock budget but more remains — resume next run via cursor.
      hasMoreAfterCap = true;
      break;
    }
  }

  if (upsertedIds.length > 0) {
    try {
      await matchAlertsForOpportunities(upsertedIds);
    } catch {
      // Alert matching failures must not fail the sync
    }
  }

  // Don't mutate source-row state during backfills
  if (!options.backfill) {
    await supabase
      .from("sources")
      .update({
        last_successful_sync_at:
          rawStored > 0
            ? now.toISOString()
            : sourceRow?.last_successful_sync_at,
        // Persist the cursor only if we hit the page cap mid-window so the
        // next routine sync can continue where we left off.
        last_cursor: hasMoreAfterCap ? currentCursor : null,
        last_error: errors.length > 0 ? errors[0] : null,
        // Sync-health (migration 048)
        last_run_at: now.toISOString(),
        last_fetched_count: totalFetched,
        last_pages: totalPages,
        last_normalize_errors: normalizeErrors,
        updated_at: now.toISOString(),
      })
      .eq("name", connector.sourceName);
  }

  return {
    source: connector.sourceName,
    fetched: totalFetched,
    pages: totalPages,
    rawStored,
    duplicatesSkipped,
    opportunitiesUpserted,
    opportunitiesErrored,
    errors,
    hasMore: hasMoreAfterCap,
    nextCursor: hasMoreAfterCap ? currentCursor : null,
  };
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** Map a normalized opportunity to the `opportunities` row shape (shared by the
 *  incremental sync and the single-page sync). */
function toOpportunityRow(opp: NormalizedOpportunity): Record<string, unknown> {
  return {
    canonical_ocid: opp.canonicalOcid ?? null,
    source_name: opp.sourceName,
    source_notice_id: opp.sourceNoticeId,
    source_url: opp.sourceUrl ?? null,
    submission_url: opp.submissionUrl ?? null,
    title: opp.title,
    description: opp.description ?? null,
    buyer_name: opp.buyerName ?? null,
    buyer_identifier: opp.buyerIdentifier ?? null,
    buyer_region: opp.buyerRegion ?? null,
    notice_type: opp.noticeType ?? null,
    procurement_stage: opp.procurementStage,
    status: opp.status,
    cpv_codes: opp.cpvCodes,
    region: opp.region ?? null,
    value_amount: opp.valueAmount ?? null,
    value_currency: opp.valueCurrency ?? "GBP",
    published_at: opp.publishedAt ?? null,
    deadline_at: opp.deadlineAt ?? null,
    contract_start_at: opp.contractStartAt ?? null,
    contract_end_at: opp.contractEndAt ?? null,
    framework_flag: opp.frameworkFlag ?? false,
    lots: opp.lots ?? null,
    documents: opp.documents ?? null,
    // The normalized fields and documents are sufficient for the app. The
    // full release would duplicate the source payload for every opportunity.
    raw_json: null,
    updated_at: new Date().toISOString(),
  };
}

function extractSourceId(raw: unknown): string | null {
  const r = raw as Record<string, unknown>;
  return typeof r?.id === "string" ? r.id : null;
}

function extractOcid(raw: unknown): string | null {
  const r = raw as Record<string, unknown>;
  return typeof r?.ocid === "string" ? r.ocid : null;
}

async function updateSourceError(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  name: string,
  message: string,
) {
  await supabase
    .from("sources")
    .update({
      last_error: message,
      // Clear any stored cursor: if it was poisoned/expired (the likely cause of
      // a page-0 failure) this lets the source self-recover next run. If the
      // cursor was already null this is a harmless no-op.
      last_cursor: null,
      updated_at: new Date().toISOString(),
    })
    .eq("name", name);
}

// ---------------------------------------------------------------------------
// Fast single-page sync with bulk DB writes
// ---------------------------------------------------------------------------

export interface SyncPageResult {
  fetched: number;
  opportunitiesUpserted: number;
  errors: string[];
  hasMore: boolean;
  nextCursor: string | null;
}

/**
 * Fetch exactly one page from a connector and write it to the DB using bulk
 * upserts — 2 DB round-trips per page instead of 200.
 *
 * Intended for the count-based "sync last N" flow. Does not update the source
 * row's last_successful_sync_at so it won't interfere with incremental syncs.
 */
export async function syncPage(
  connector: ProcurementSourceConnector,
  options: {
    cursor?: string | null;
    limit?: number;
    /** Date window to query. Defaults to 90 days → now for a bounded catalog. */
    from?: Date;
    to?: Date;
  } = {},
): Promise<SyncPageResult> {
  const supabase = getServiceSupabase();
  const errors: string[] = [];

  const to = options.to ?? new Date();
  const from =
    options.from ?? new Date(to.getTime() - 90 * 24 * 60 * 60 * 1000);
  const limit = options.limit ?? SYNC_LIMIT;

  let fetchResult;
  try {
    fetchResult = await connector.fetchSince({
      from,
      to,
      cursor: options.cursor ?? null,
      limit,
    });
  } catch (err) {
    return {
      fetched: 0,
      opportunitiesUpserted: 0,
      errors: [err instanceof Error ? err.message : String(err)],
      hasMore: false,
      nextCursor: null,
    };
  }

  const { rawItems, hasMore } = fetchResult;
  const nextCursor: string | null = fetchResult.nextCursor ?? null;

  if (rawItems.length === 0) {
    return {
      fetched: 0,
      opportunitiesUpserted: 0,
      errors: [],
      hasMore,
      nextCursor,
    };
  }

  // --- Bulk insert raw_notices (skip exact duplicates) ---
  const rawRows = rawItems.map((raw) => ({
    source_name: connector.sourceName,
    source_notice_id: extractSourceId(raw) ?? hashPayload(raw),
    ocid: extractOcid(raw),
    raw_payload: {},
    content_hash: hashPayload(raw),
    fetched_at: fetchResult.fetchedAt,
    parser_version: "1",
  }));

  // Unique constraint is (source_name, source_notice_id, content_hash) — all 3 needed
  const { error: rawErr } = await supabase
    .from("raw_notices")
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .upsert(rawRows as any, {
      onConflict: "source_name,source_notice_id,content_hash",
      ignoreDuplicates: true,
    });

  if (rawErr) errors.push(`raw_notices: ${rawErr.message}`);

  // --- Normalize all items in parallel ---
  const normalizeResults = await Promise.allSettled(
    rawItems.map((raw) => connector.normalize(raw)),
  );

  let opps: NormalizedOpportunity[] = [];
  for (const r of normalizeResults) {
    if (r.status === "rejected") {
      errors.push(`normalize: ${String(r.reason)}`);
      continue;
    }
    opps.push(...r.value);
  }
  if (connector.overlapsNational) {
    opps = await dropAlreadyListed(supabase, opps);
  }
  const oppRows = opps.map(toOpportunityRow);

  let opportunitiesUpserted = 0;
  if (oppRows.length > 0) {
    // .select() is intentionally omitted: PostgREST returns an empty array for
    // ON CONFLICT DO NOTHING even when rows are inserted, so we can't rely on
    // the returned count. Report oppRows.length (rows attempted) instead.
    const { error: oppErr } = await supabase
      .from("opportunities")
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .upsert(oppRows as any, {
        onConflict: "source_name,source_notice_id",
        ignoreDuplicates: true, // never overwrite an existing opportunity
      });

    if (oppErr) {
      errors.push(`opportunities: ${oppErr.message}`);
    } else {
      opportunitiesUpserted = oppRows.length;
    }
  }

  return {
    fetched: rawItems.length,
    opportunitiesUpserted,
    errors,
    hasMore,
    nextCursor,
  };
}

/** Ensure source rows exist in the sources table (idempotent). */
export async function seedSources(): Promise<void> {
  const supabase = getServiceSupabase();

  const rows: Array<Omit<SourceRow, "id" | "created_at" | "updated_at">> = [
    {
      name: "find-tender",
      display_name: "Find a Tender",
      type: "OCDS API",
      base_url: "https://www.find-tender.service.gov.uk",
      enabled: true,
      last_successful_sync_at: null,
      last_cursor: null,
      last_error: null,
    },
    {
      name: "contracts-finder",
      display_name: "Contracts Finder",
      type: "OCDS API",
      base_url: "https://www.contractsfinder.service.gov.uk",
      enabled: true,
      last_successful_sync_at: null,
      last_cursor: null,
      last_error: null,
    },
    {
      name: "public-contracts-scotland",
      display_name: "Public Contracts Scotland",
      type: "OCDS API",
      base_url: "https://api.publiccontractsscotland.gov.uk",
      enabled: true,
      last_successful_sync_at: null,
      last_cursor: null,
      last_error: null,
    },
    {
      name: "sell2wales",
      display_name: "Sell2Wales",
      type: "OCDS API",
      base_url: "https://api.sell2wales.gov.wales",
      enabled: true,
      last_successful_sync_at: null,
      last_cursor: null,
      last_error: null,
    },
    {
      name: "procontract",
      display_name: "ProContract",
      type: "Web pages",
      base_url: "https://procontract.due-north.com",
      enabled: true,
      last_successful_sync_at: null,
      last_cursor: null,
      last_error: null,
    },
    {
      name: "etenders-ni",
      display_name: "eTendersNI",
      type: "Manual / Import",
      base_url: null,
      enabled: false,
      last_successful_sync_at: null,
      last_cursor: null,
      last_error: null,
    },
    {
      name: "manual-upload",
      display_name: "Manual Upload",
      type: "File upload",
      base_url: null,
      enabled: true,
      last_successful_sync_at: null,
      last_cursor: null,
      last_error: null,
    },
  ];

  for (const row of rows) {
    await supabase
      .from("sources")
      .upsert(
        { ...row, updated_at: new Date().toISOString() },
        { onConflict: "name" },
      );
  }
}
