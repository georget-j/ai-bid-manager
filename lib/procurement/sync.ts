import type { SupabaseClient } from "@supabase/supabase-js";
import { getServiceSupabase } from "@/lib/supabase-service";
import { hashPayload } from "./hash";
import { matchAlertsForOpportunities } from "./alerts";
import { dropAlreadyListed } from "./duplicates";
import { archiveNotices } from "@/lib/catalog/archive";
import { RateLimitedError } from "@/lib/catalog/feed";
import { recordListNotices } from "@/lib/catalog/list-notices";
import { nextDueAt } from "@/lib/catalog/schedule";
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
  /** The whole window was read and stored. */
  complete: boolean;
}

// How far back to read again after a parser change. Covers nearly every tender
// that is still open.
const REREAD_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
// A source that keeps failing part of the way through isn't read again for ever.
const REREAD_GIVE_UP_DAYS = 3;
const DEFAULT_CADENCE_MINUTES = 20 * 60;
const LOOKBACK_HOURS = Number(
  process.env.PROCUREMENT_SYNC_LOOKBACK_HOURS ?? "24",
);
const SYNC_LIMIT = Number(process.env.PROCUREMENT_SYNC_LIMIT ?? "100");
// Max pages per syncSource call — prevents runaway fetches / Vercel timeouts
const MAX_PAGES = Number(process.env.PROCUREMENT_MAX_PAGES ?? "20");
// Each window starts this long before the last one ended, in case a source publishes
// a notice late. Dedup makes reading it again harmless. A missed run needs no overlap:
// windows start from the last complete one, however long ago that was.
const OVERLAP_MINUTES = Number(
  process.env.PROCUREMENT_SYNC_OVERLAP_MINUTES ?? "360",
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
  const parserVersion = connector.parserVersion ?? "1";
  // The stored notices were read by an older parser. New ones still come first:
  // this only notes what to read again, and rereadOldNotices does it afterwards.
  const parserChanged =
    !options.fromDate &&
    options.cursor === undefined &&
    Boolean(sourceRow) &&
    (sourceRow.parser_version ?? "1") !== parserVersion;
  const from =
    options.fromDate ??
    (sourceRow?.last_successful_sync_at
      ? new Date(
          new Date(sourceRow.last_successful_sync_at).getTime() -
            OVERLAP_MINUTES * 60 * 1000,
        )
      : new Date(now.getTime() - LOOKBACK_HOURS * 60 * 60 * 1000));
  // An unfinished walk keeps the end date it started with.
  const resuming =
    options.cursor === undefined &&
    !options.fromDate &&
    Boolean(sourceRow?.last_cursor);
  const to =
    options.toDate ??
    (resuming && sourceRow?.window_to ? new Date(sourceRow.window_to) : now);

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
  // Something wasn't stored, so this window has to be read again.
  let incomplete = false;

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
      if (err instanceof RateLimitedError) {
        // Keep the place and carry on next run.
        hasMoreAfterCap = true;
        break;
      }
      if (totalPages === 0) {
        // A backfill blip must NOT clobber the forward-sync status (it runs
        // against old windows and is best-effort). For a forward page-0 failure
        // we record the error AND clear any stored cursor, so a poisoned/expired
        // cursor can't wedge the source — the next run restarts from the date
        // window, which dedup makes idempotent.
        if (!options.backfill) {
          await updateSourceError(
            supabase,
            sourceRow,
            connector.sourceName,
            msg,
          );
          await recordRun(supabase, {
            source_name: connector.sourceName,
            started_at: now.toISOString(),
            window_from: from.toISOString(),
            window_to: to.toISOString(),
            complete: false,
            errors: [msg],
          });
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
          complete: false,
        };
      }
      errors.push(`page ${totalPages + 1} fetch: ${msg}`);
      // Try this page again next run. If it fails again as the first page, the
      // cursor is cleared and the window starts over.
      incomplete = true;
      hasMoreAfterCap = true;
      break;
    }

    const { rawItems, hasMore } = fetchResult;
    const nextPageCursor: string | null = fetchResult.nextCursor ?? null;
    totalFetched += rawItems.length;
    totalPages++;
    if (fetchResult.partial) {
      errors.push(fetchResult.partial);
      incomplete = true;
    }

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

    // Seen before, but by an older parser: store it again, archive it only once.
    const outdatedHashes = new Set<string>();
    const existingHashes = new Set<string>();
    for (const group of chunk(
      pageItems.map((i) => i.hash),
      100,
    )) {
      const { data: rows } = await supabase
        .from("raw_notices")
        .select("content_hash, parser_version")
        .eq("source_name", connector.sourceName)
        .in("content_hash", group);
      for (const row of rows ?? []) {
        const current = (row.parser_version ?? "1") === parserVersion;
        (current ? existingHashes : outdatedHashes).add(row.content_hash);
      }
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
        parser_version: parserVersion,
      }));
      const archiveError = await archiveNotices(
        supabase,
        connector.sourceName,
        fetchResult.fetchedAt,
        freshItems.filter((i) => !outdatedHashes.has(i.hash)).map((i) => i.raw),
      );
      // The archive is a backup. Losing a page of it mustn't hold up tenders.
      if (archiveError) errors.push(`archive: ${archiveError}`);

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

      const stored = await storeOpportunities(supabase, oppRows);
      errors.push(...stored.errors);
      opportunitiesErrored += oppRows.length - stored.ids.length;
      opportunitiesUpserted += stored.ids.length;
      upsertedIds.push(...stored.ids);

      if (oppRows.length > 0 && stored.ids.length === 0) {
        // Nothing went in, so the database is the problem, not a notice. Without
        // receipts, the next run reads these notices again.
        incomplete = true;
      } else {
        await linkVersions(supabase, oppRows, errors);
        errors.push(
          ...(await recordListNotices(
            supabase,
            freshItems.flatMap((item, i) => {
              const res = normResults[i];
              return res.status === "fulfilled"
                ? res.value.map((opp) => ({ raw: item.raw, opp }))
                : [];
            }),
          )),
        );
        // Receipts go last: a notice with a receipt is never read again.
        const { error: rawErr } = await supabase
          .from("raw_notices")
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .upsert(rawRows as any, {
            onConflict: "source_name,source_notice_id,content_hash",
            ignoreDuplicates: false,
          });
        if (rawErr) errors.push(`raw_notices: ${rawErr.message}`);
        else rawStored += freshItems.length;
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
    } catch (err) {
      // Alert matching failures must not fail the sync
      console.error("[alerts]", err);
    }
  }

  const complete = !hasMoreAfterCap && !incomplete;
  // A window chosen by hand only moves the routine sync's place if it covers
  // everything since that place.
  const place = sourceRow?.last_successful_sync_at
    ? new Date(sourceRow.last_successful_sync_at)
    : null;
  const routine = !options.fromDate || !place || (from <= place && to >= place);

  if (!options.backfill) {
    await recordRun(supabase, {
      source_name: connector.sourceName,
      started_at: now.toISOString(),
      window_from: from.toISOString(),
      window_to: to.toISOString(),
      pages: totalPages,
      fetched: totalFetched,
      stored: opportunitiesUpserted,
      duplicates: duplicatesSkipped,
      complete,
      errors: errors.slice(0, 20),
    });
  }

  // Don't mutate source-row state during backfills
  if (!options.backfill && routine) {
    await supabase
      .from("sources")
      .update({
        // Everything up to `to` is stored only once the walk is finished.
        last_successful_sync_at: complete
          ? to.toISOString()
          : sourceRow?.last_successful_sync_at,
        ...(parserChanged && {
          parser_version: parserVersion,
          reread_from: new Date(
            now.getTime() - REREAD_DAYS * DAY_MS,
          ).toISOString(),
          reread_to: now.toISOString(),
          reread_cursor: null,
        }),
        last_cursor: hasMoreAfterCap ? currentCursor : null,
        window_to: hasMoreAfterCap ? to.toISOString() : null,
        next_due_at: nextDueAt(
          new Date(),
          sourceRow?.cadence_minutes ?? DEFAULT_CADENCE_MINUTES,
          sourceRow?.consecutive_failures ?? 0,
          { complete, failed: incomplete, answered: totalFetched > 0 },
        ).toISOString(),
        locked_until: null,
        consecutive_failures: incomplete
          ? (sourceRow?.consecutive_failures ?? 0) + 1
          : 0,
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
    complete,
  };
}

/**
 * Carry on reading a source's last 90 days again after a parser change, for as long
 * as `timeBudgetMs` allows. Call it after the routine sync, so new notices never
 * wait for old ones. Null when there is nothing to read again.
 */
export async function rereadOldNotices(
  connector: ProcurementSourceConnector,
  options: { maxPages: number; timeBudgetMs: number },
): Promise<SyncResult | null> {
  const supabase = getServiceSupabase();
  const { data: row } = await supabase
    .from("sources")
    .select("*")
    .eq("name", connector.sourceName)
    .single();
  if (!row?.reread_from || !row.reread_to) return null;

  const result = await syncSource(connector, {
    ...options,
    fromDate: new Date(row.reread_from),
    toDate: new Date(row.reread_to),
    cursor: row.reread_cursor ?? null,
    backfill: true,
  });
  const tooOld =
    Date.now() - Date.parse(row.reread_to) > REREAD_GIVE_UP_DAYS * DAY_MS;
  const over = result.complete || tooOld;
  if (tooOld && !result.complete) {
    console.error(
      `[reread] ${connector.sourceName}: stopped early. ${result.errors[0] ?? ""}`,
    );
  }
  await supabase
    .from("sources")
    .update({
      // With no place to carry on from, the next call starts the window again.
      // Notices already read are skipped.
      reread_cursor: over ? null : result.nextCursor,
      ...(over && { reread_from: null, reread_to: null }),
    })
    .eq("name", connector.sourceName);
  return result;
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
    winners: opp.winners ?? null,
    how_bought: opp.howBought ?? null,
    expected_at: opp.expectedAt ?? null,
    // An empty place means the notice was read and anyone can bid.
    local_only: opp.localOnly === undefined ? null : (opp.localOnly?.place ?? ""),
    local_only_words: opp.localOnly?.words ?? null,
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

/**
 * Upsert a page. One notice the database refuses fails the whole statement, so a
 * failed page is retried a notice at a time to lose only the bad one.
 */
async function storeOpportunities(
  supabase: SupabaseClient,
  rows: Array<Record<string, unknown>>,
): Promise<{ ids: string[]; errors: string[] }> {
  const upsert = (batch: Array<Record<string, unknown>>) =>
    supabase
      .from("opportunities")
      .upsert(batch, {
        onConflict: "source_name,source_notice_id",
        ignoreDuplicates: false,
      })
      .select("id");

  if (rows.length === 0) return { ids: [], errors: [] };
  const { data, error } = await upsert(rows);
  if (!error) return { ids: (data ?? []).map((r) => r.id), errors: [] };
  if (rows.length === 1) {
    return {
      ids: [],
      errors: [`${rows[0].source_notice_id}: ${error.message}`],
    };
  }

  const ids: string[] = [];
  const errors: string[] = [];
  for (const row of rows) {
    const one = await upsert([row]);
    if (one.error) errors.push(`${row.source_notice_id}: ${one.error.message}`);
    else ids.push(...(one.data ?? []).map((r) => r.id));
    if (ids.length === 0 && errors.length === 3) break; // the database is down
  }
  return { ids, errors };
}

/** Link these notices to other notices about the same tenders. */
async function linkVersions(
  supabase: SupabaseClient,
  rows: Array<Record<string, unknown>>,
  errors: string[],
) {
  const ocids = [...new Set(rows.map((r) => r.canonical_ocid).filter(Boolean))];
  if (ocids.length === 0) return;
  const { error } = await supabase.rpc("link_notice_versions", {
    p_ocids: ocids,
  });
  if (error) errors.push(`link versions: ${error.message}`);
}

async function recordRun(
  supabase: SupabaseClient,
  run: Record<string, unknown>,
) {
  const { error } = await supabase.from("source_runs").insert(run);
  if (error) console.error(`[source_runs] ${error.message}`);
}

async function updateSourceError(
  supabase: SupabaseClient,
  sourceRow: {
    cadence_minutes?: number;
    consecutive_failures?: number;
  } | null,
  name: string,
  message: string,
) {
  const now = new Date();
  const failures = sourceRow?.consecutive_failures ?? 0;
  await supabase
    .from("sources")
    .update({
      last_error: message,
      // Clear any stored cursor: if it was poisoned/expired (the likely cause of
      // a page-0 failure) this lets the source self-recover next run. If the
      // cursor was already null this is a harmless no-op.
      last_cursor: null,
      window_to: null,
      last_run_at: now.toISOString(),
      next_due_at: nextDueAt(
        now,
        sourceRow?.cadence_minutes ?? DEFAULT_CADENCE_MINUTES,
        failures,
        { complete: false, failed: true },
      ).toISOString(),
      locked_until: null,
      consecutive_failures: failures + 1,
      updated_at: now.toISOString(),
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
    parser_version: connector.parserVersion ?? "1",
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
      await linkVersions(supabase, oppRows, errors);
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
