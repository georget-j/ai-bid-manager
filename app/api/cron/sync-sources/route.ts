import { NextRequest, NextResponse } from "next/server";
import { fillInDetails } from "@/lib/procurement/fill-in";
import { rereadOldNotices, syncSource } from "@/lib/procurement/sync";
import { getServiceSupabase } from "@/lib/supabase-service";
import { pruneRawReceipts } from "@/lib/catalog-retention";
import { CONNECTORS } from "@/lib/procurement/connectors";
import { markDuplicates } from "@/lib/procurement/duplicates";
import { checkListPages } from "@/lib/catalog/list-pages";
import { syncRepairGrants } from "@/lib/repair-grants/sync";
import { checkAi } from "@/lib/openai";
import { warnAboutFailingSources } from "@/lib/catalog/warnings";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // 5 min — sources can be slow

/**
 * Reads the sources that are due, each on its own schedule (sources.cadence_minutes).
 * Calling it often is cheap and safe: when nothing is due it does nothing, and a
 * source being read is leased so a second call leaves it alone.
 */
export async function GET(request: NextRequest) {
  // Require CRON_SECRET — same pattern as /api/cron/escalate
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "CRON_SECRET environment variable is not configured" },
      { status: 500 },
    );
  }
  const auth = request.headers.get("authorization");
  if (auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getServiceSupabase();
  const { data: due, error: claimError } = await supabase.rpc(
    "claim_due_sources",
    { p_names: CONNECTORS.map((c) => c.sourceName) },
  );
  if (claimError) {
    return NextResponse.json({ error: claimError.message }, { status: 500 });
  }

  const dueNames = new Set(
    ((due ?? []) as Array<{ name: string }>).map((s) => s.name),
  );
  const enabled = CONNECTORS.filter((c) => dueNames.has(c.sourceName));

  // A few buyers' pages each time, alongside the sources.
  const listPages = checkListPages(supabase).catch((err) => {
    console.error("[cron/sync-sources]", err);
    return 0;
  });
  const aiWorking = checkAi();
  const repairGrants = syncRepairGrants(supabase).catch((err) => {
    console.error("[cron/sync-sources]", err);
    return 0;
  });

  // Pull as much as fits in the function's time budget rather than a tiny fixed
  // page cap (was 5 pages ≈ 500 notices/run). Higher cap + per-source wall-clock
  // budget under maxDuration; anything not reached resumes via the saved cursor.
  const MAX_PAGES = Number(process.env.PROCUREMENT_CRON_MAX_PAGES ?? "25");
  const OVERALL_BUDGET_MS = 240_000; // stay well under maxDuration (300s)
  const startedAt = Date.now();

  // Sync all sources in PARALLEL. They are distinct hosts (find-tender,
  // contractsfinder, publiccontractsscotland, sell2wales), so concurrency does
  // not hammer any single API — and total wall-clock becomes ~max(per-source)
  // instead of the sum. Each source gets the full forward budget; a slow/failing
  // source can't starve the others, and resumes via its saved cursor next run.
  const settled = await Promise.allSettled(
    enabled.map((connector) =>
      syncSource(connector, {
        maxPages: MAX_PAGES,
        timeBudgetMs: OVERALL_BUDGET_MS,
      }),
    ),
  );
  const results = settled.map((s, i) =>
    s.status === "fulfilled"
      ? s.value
      : {
          source: enabled[i].sourceName,
          error:
            s.reason instanceof Error ? s.reason.message : String(s.reason),
          fetched: 0,
          pages: 0,
          rawStored: 0,
          duplicatesSkipped: 0,
          opportunitiesUpserted: 0,
          opportunitiesErrored: 0,
          errors: [
            s.reason instanceof Error ? s.reason.message : String(s.reason),
          ],
          hasMore: false,
          nextCursor: null,
          complete: false,
        },
  );

  const timeLeft = () => OVERALL_BUDGET_MS - (Date.now() - startedAt);

  // ── Details missing from older notices ────────────────────────────────────────────────────────────
  const filledIn =
    timeLeft() < 60_000
      ? 0
      : await fillInDetails(45_000).catch((err) => {
          console.error("[cron/sync-sources]", err);
          return 0;
        });

  // ── Old notices to read again after a parser change ──────────────────────
  // Only once the new ones are in, with whatever time is left.
  const reread: Array<Record<string, unknown>> = [];
  const { data: toReread } = await supabase
    .from("sources")
    .select("name")
    .eq("enabled", true)
    .not("reread_from", "is", null);
  for (const [i, { name }] of (toReread ?? []).entries()) {
    const connector = CONNECTORS.find((c) => c.sourceName === name);
    // An even share, so one slow source can't hold up the others.
    const share = timeLeft() / (toReread!.length - i);
    if (!connector || share < 30_000) continue;
    try {
      const res = await rereadOldNotices(connector, {
        maxPages: MAX_PAGES,
        timeBudgetMs: share,
      });
      if (res) {
        reread.push({
          source: name,
          fetched: res.fetched,
          complete: res.complete,
          errors: res.errors.slice(0, 3),
        });
      }
    } catch (err) {
      console.error(`[cron/sync-sources] reread ${name}:`, err);
    }
  }

  if (enabled.length === 0 && reread.length === 0 && filledIn === 0) {
    return NextResponse.json({
      message: "Nothing is due",
      results: [],
      listPagesChecked: await listPages,
      repairGrantListsChecked: await repairGrants,
      aiWorking: await aiWorking,
    });
  }

  // ── Bounded rolling historical catch-up ──────────────────────────────────
  // If wall-clock budget remains, sweep ONE source one window further back into
  // history. The watermark advances every run (even on empty windows) so the
  // sweep can't stall, and completes once it reaches the 2-year floor.
  const HISTORY_FLOOR = new Date(Date.now() - 2 * 365 * 24 * 60 * 60 * 1000);
  const CHUNK_MS = 14 * 24 * 60 * 60 * 1000;
  const catchUp: Array<Record<string, unknown>> = [];
  const byName = new Map(CONNECTORS.map((c) => [c.sourceName, c]));

  // Historical backfills can add years of notices. Keep them opt-in while this
  // portfolio runs within the Free database allowance.
  if (
    process.env.CATALOG_BACKFILL_ENABLED === "true" &&
    Date.now() - startedAt < OVERALL_BUDGET_MS - 30_000
  ) {
    const { data: srcRows } = await supabase
      .from("sources")
      .select("name, backfill_watermark, backfill_complete")
      .eq("enabled", true)
      .eq("backfill_complete", false);

    for (const s of srcRows ?? []) {
      const connector = byName.get(s.name);
      if (!connector) continue;

      const wm = s.backfill_watermark
        ? new Date(s.backfill_watermark)
        : new Date();
      if (wm.getTime() <= HISTORY_FLOOR.getTime()) {
        await supabase
          .from("sources")
          .update({ backfill_complete: true })
          .eq("name", s.name);
        continue;
      }

      const to = wm;
      const from = new Date(
        Math.max(HISTORY_FLOOR.getTime(), wm.getTime() - CHUNK_MS),
      );
      const remaining = OVERALL_BUDGET_MS - (Date.now() - startedAt);
      try {
        const res = await syncSource(connector, {
          fromDate: from,
          toDate: to,
          backfill: true, // don't disturb forward-sync state/health
          maxPages: 8,
          timeBudgetMs: Math.max(15_000, remaining - 10_000),
        });
        catchUp.push({
          source: s.name,
          window: `${from.toISOString().slice(0, 10)}..${to
            .toISOString()
            .slice(0, 10)}`,
          fetched: res.fetched,
          upserted: res.opportunitiesUpserted,
        });
      } catch (err) {
        catchUp.push({
          source: s.name,
          error: err instanceof Error ? err.message : String(err),
        });
      }

      // Advance regardless so an empty window never stalls the sweep.
      await supabase
        .from("sources")
        .update({
          backfill_watermark: from.toISOString(),
          backfill_complete: from.getTime() <= HISTORY_FLOOR.getTime(),
        })
        .eq("name", s.name);

      break; // one source per run to stay within the time budget
    }
  }

  const totalNew = results.reduce(
    (s, r) => s + (r.opportunitiesUpserted ?? 0),
    0,
  );
  console.log(
    `[cron/sync-sources] synced ${enabled.length} sources, ${totalNew} new opportunities, ${catchUp.length} catch-up sweep(s)`,
  );

  let copiesChanged = 0;
  try {
    copiesChanged = await markDuplicates(supabase);
  } catch (err) {
    console.error("[cron/sync-sources]", err);
  }

  await warnAboutFailingSources(supabase, [...dueNames]);
  await pruneRawReceipts("raw_notices");

  return NextResponse.json({
    ok: true,
    results,
    reread,
    filledIn,
    catchUp,
    copiesChanged,
    listPagesChecked: await listPages,
    repairGrantListsChecked: await repairGrants,
    aiWorking: await aiWorking,
  });
}
