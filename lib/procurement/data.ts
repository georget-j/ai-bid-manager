import { getServiceSupabase } from "@/lib/supabase-service";
import type {
  OpportunityRow,
  BidPipelineRow,
  OpportunityMatchRow,
  OrganisationProfileRow,
} from "./types";
import { cpvPrefix, cpvSearchPrefixes } from "./cpv";
import { placeSearch } from "./places";
import {
  escapeRegExp,
  patternFilter,
  titleSearchTerms,
  tradeFilters,
} from "./terms";
import {
  doesFocusTrade,
  FOCUS_TENDER_FILTER,
  type TenderFilter,
} from "@/lib/focus";
import { tenderFilterFor } from "@/lib/firm-jobs";
import { getRequestOrgId } from "@/lib/org";
import { readForAll, SharedReads } from "@/lib/share-read";

// ── Opportunities ─────────────────────────────────────────────────────────────

// List/scoring paths never read the heavy jsonb (raw_json / documents / lots) — only
// the single-row getOpportunity() does. Projecting the scalar columns avoids shipping
// ~4 KB of unused raw_json per row (×50 list / ×300 recommendations) every request.
const LIST_COLUMNS =
  "id, canonical_ocid, source_name, source_notice_id, source_url, submission_url, " +
  "title, description, buyer_name, buyer_identifier, buyer_region, notice_type, " +
  "procurement_stage, status, cpv_codes, region, value_amount, value_currency, " +
  "published_at, deadline_at, lot_titles, contract_start_at, contract_end_at, framework_flag, local_only, " +
  "created_at, updated_at";

export interface ListOpportunitiesOptions {
  orgId?: string;
  status?: string;
  stage?: string;
  region?: string;
  search?: string;
  buyer?: string;
  /** Deadline status: "open" (future or no deadline), "soon" (≤7d), "closed" (past). */
  deadline?: string;
  /** source_name exact match (e.g. "contracts-finder"). */
  source?: string;
  /** CPV division prefix, e.g. "72" for IT services. */
  sector?: string;
  anyOf?: TenderFilter;
  /** Only frameworks whose description has this word. Slow without a status. */
  frameworkAbout?: string;
  valueMin?: number;
  valueMax?: number;
  /** Only notices published at or after this time. */
  publishedSince?: Date;
  limit?: number;
  offset?: number;
  /** Select the full row incl. raw_json/documents/lots (default: narrowed columns). */
  full?: boolean;
}

/** New jobs arrive every 30 minutes, so two more go unnoticed. */
const KEEP_MS = 2 * 60_000;
const tradeSearches = new SharedReads(KEEP_MS);

export async function listOpportunities(
  opts: ListOpportunitiesOptions,
): Promise<{ opportunities: OpportunityRow[]; total: number }> {
  // Searches by trade are the slow ones, and most visitors make the same few.
  const slow = opts.anyOf || opts.frameworkAbout;
  return slow
    ? tradeSearches.get(JSON.stringify(opts), () => {
        // Each two minutes has its own key, so a closed job never lingers.
        const slot = Math.floor(Date.now() / KEEP_MS);
        return readForAll(
          `trade ${slot} ${JSON.stringify(opts)}`,
          KEEP_MS / 1000,
          () => findOpportunities(opts),
        );
      })
    : findOpportunities(opts);
}

async function findOpportunities(
  opts: ListOpportunitiesOptions,
): Promise<{ opportunities: OpportunityRow[]; total: number }> {
  const {
    status,
    stage,
    region,
    search,
    buyer,
    deadline,
    source,
    sector,
    valueMin,
    valueMax,
    limit = 50,
    offset = 0,
  } = opts;

  const supabase = getServiceSupabase();
  // Without a status or a trade, an exact count reads the whole table and times
  // out. Finding the rows themselves is fast either way.
  const count = status || opts.anyOf ? "exact" : "estimated";

  function filtered(select: { count?: "exact" | "estimated"; head?: boolean }) {
    let query = supabase
      .from("opportunities")
      .select(opts.full ? "*" : LIST_COLUMNS, select)
      // Jobs firms added themselves are private.
      .is("added_by_org_id", null);

    // One row per tender: leave out older versions and other sources' copies.
    if (!status || status === "active" || status === "planned") {
      query = query.is("replaced_by", null);
    }
    if (status) query = query.eq("status", status);
    if (stage) query = query.eq("procurement_stage", stage);
    if (region) query = query.or(placeFilter(region));
    if (buyer) query = query.ilike("buyer_name", `%${buyer}%`);
    if (search) {
      // Buyers write "reroofing", "re-roofing" and "re roofing".
      query = /\bre[- ]?roof/i.test(search)
        ? query.filter(
            "title",
            "imatch",
            escapeRegExp(search).replace(/\bre[- ]?roof/gi, "re[- ]?roof"),
          )
        : query.ilike("title", `%${search}%`);
    }
    if (source) query = query.eq("source_name", source);
    // CPV division prefix: cpv_search is space-padded so "% 72%" = a code starting with 72.
    if (sector) query = query.ilike("cpv_search", `% ${sector}%`);
    if (opts.anyOf) {
      const filters = tradeFilters(opts.anyOf);
      const h = opts.anyOf.heritage;
      if (h) {
        const isHeritage = [
          ...h.cpvPrefixes.map((p) => `cpv_search.ilike."% ${p}%"`),
          patternFilter("title", h.title),
          patternFilter("description", h.description),
        ].join(",");
        filters.push(
          `and(or(${isHeritage}),${patternFilter("description", h.roofWork)})`,
        );
      }
      if (filters.length > 0) query = query.or(filters.join(","));
    }
    if (opts.frameworkAbout) {
      query = query
        .eq("framework_flag", true)
        .filter("description", "imatch", `\\m${opts.frameworkAbout}\\M`);
    }
    if (valueMin != null) query = query.gte("value_amount", valueMin);
    if (valueMax != null) query = query.lte("value_amount", valueMax);
    if (opts.publishedSince) {
      query = query.gte("published_at", opts.publishedSince.toISOString());
    }
    return query;
  }

  const now = new Date();

  if (deadline === "open") {
    // Open means a future deadline or none. Asked for together, the database walks
    // every expired notice before it reaches the first open one, which can time
    // out. Asked for separately, each half goes straight to its rows. Notices
    // with no deadline come last, newest first.
    const nowIso = now.toISOString();
    const [dated, datedCount, undatedCount] = await Promise.all([
      filtered({})
        .gte("deadline_at", nowIso)
        .order("deadline_at", { ascending: true })
        .range(offset, offset + limit - 1),
      filtered({ count, head: true }).gte("deadline_at", nowIso),
      filtered({ count, head: true }).is("deadline_at", null),
    ]);
    const rows = rowsOrThrow(dated);
    const datedTotal = countOrThrow(datedCount);
    const undatedTotal = countOrThrow(undatedCount);

    const missing = limit - rows.length;
    if (missing > 0 && undatedTotal > 0) {
      // An estimated count can be out, so rows found here outrank it.
      const start = rows.length > 0 ? 0 : Math.max(0, offset - datedTotal);
      rows.push(
        ...rowsOrThrow(
          await filtered({})
            .is("deadline_at", null)
            .order("published_at", { ascending: false, nullsFirst: false })
            .order("id", { ascending: true })
            .range(start, start + missing - 1),
        ),
      );
    }
    return { opportunities: rows, total: datedTotal + undatedTotal };
  }

  let query = filtered({ count });
  if (deadline === "soon") {
    const soon = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    query = query
      .gte("deadline_at", now.toISOString())
      .lte("deadline_at", soon.toISOString());
  } else if (deadline === "closed") {
    query = query.lt("deadline_at", now.toISOString());
  }

  const result = await query
    // Closed ones, latest first.
    .order("deadline_at", {
      ascending: deadline !== "closed",
      nullsFirst: false,
    })
    .range(offset, offset + limit - 1);

  return { opportunities: rowsOrThrow(result), total: result.count ?? 0 };
}

/** A typed place as a PostgREST filter. Quotes and backslashes are escaped. */
function placeFilter(typed: string): string {
  const { terms, wider, sourceName } = placeSearch(typed);
  const filters = terms.map(
    (t) => `region.ilike."%${t.replace(/[\\"]/g, "\\$&")}%"`,
  );
  if (wider) filters.push(patternFilter("region", wider));
  if (sourceName) filters.push(`source_name.eq.${sourceName}`);
  return filters.join(",");
}

type ListError = { message: string } | null;

function rowsOrThrow(result: {
  data: unknown;
  error: ListError;
}): OpportunityRow[] {
  if (result.error)
    throw new Error(`Failed to list opportunities: ${result.error.message}`);
  return (result.data ?? []) as OpportunityRow[];
}

function countOrThrow(result: {
  count: number | null;
  error: ListError;
}): number {
  if (result.error)
    throw new Error(
      `Failed to count opportunities: ${result.error.message || "timed out"}`,
    );
  return result.count ?? 0;
}

/**
 * Live tenders worth scoring for a profile. The catalog is far larger than one
 * request can score, so taking only the soonest-closing tenders would hide most
 * of a trade's work. This adds the soonest-closing ones that match the profile's
 * CPV codes, or its services and keywords by title, however far off they are.
 * Titles matter because buyers often file trade work under a general code.
 */
export async function listCandidatesForProfile(
  profile: Pick<OrganisationProfileRow, "cpv_codes" | "services" | "keywords">,
  limit: number,
): Promise<OpportunityRow[]> {
  const live = { status: "active", deadline: "open", limit };
  // Roofing under a wider code is found by its description instead.
  const roofer = doesFocusTrade(profile);
  const cpvPrefixes = roofer
    ? profile.cpv_codes.map(cpvPrefix).filter(Boolean)
    : cpvSearchPrefixes(profile.cpv_codes);
  const titleTerms = titleSearchTerms([
    ...profile.services,
    ...profile.keywords,
  ]);
  // Nothing to go by, so any open job will do.
  if (cpvPrefixes.length + titleTerms.length === 0) {
    return (await listOpportunities(live)).opportunities;
  }
  const { opportunities } = await listOpportunities({
    ...live,
    anyOf: {
      cpvPrefixes,
      titleTerms,
      described: roofer ? FOCUS_TENDER_FILTER.described : undefined,
      heritage: tenderFilterFor(profile).heritage,
    },
  });
  return opportunities;
}

/** Null for a job another firm added itself, as if it didn't exist. */
export async function getOpportunity(
  id: string,
): Promise<OpportunityRow | null> {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from("opportunities")
    .select("*")
    .eq("id", id)
    .single();
  if (error) return null;
  const opp = data as OpportunityRow;
  if (opp.added_by_org_id && opp.added_by_org_id !== (await getRequestOrgId()))
    return null;
  return opp;
}

// ── Pipeline ──────────────────────────────────────────────────────────────────

export async function getPipelineByOrg(
  orgId: string,
): Promise<BidPipelineRow[]> {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from("bid_pipeline")
    .select("*")
    .eq("org_id", orgId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Failed to fetch pipeline: ${error.message}`);
  return (data ?? []) as BidPipelineRow[];
}

/**
 * Takes a bid off My bids. Its stage, past jobs and notes are kept, and come back if
 * the firm adds the tender again. False when it isn't this firm's.
 */
export async function removeFromPipeline(
  id: string,
  orgId: string,
): Promise<boolean> {
  const supabase = getServiceSupabase();
  const { data: bid, error } = await supabase
    .from("bid_pipeline")
    .select("*")
    .eq("id", id)
    .eq("org_id", orgId)
    .maybeSingle();
  if (error) throw new Error(`Failed to read bid: ${error.message}`);
  if (!bid) return false;
  const { error: keepError } = await supabase.from("removed_bids").upsert(
    {
      org_id: orgId,
      opportunity_id: bid.opportunity_id,
      bid,
      removed_at: new Date().toISOString(),
    },
    { onConflict: "org_id,opportunity_id" },
  );
  if (keepError) throw new Error(`Failed to keep bid: ${keepError.message}`);
  const { error: removeError } = await supabase
    .from("bid_pipeline")
    .delete()
    .eq("id", id)
    .eq("org_id", orgId);
  if (removeError) {
    throw new Error(`Failed to remove bid: ${removeError.message}`);
  }
  return true;
}

/**
 * Puts back a bid that was taken off My bids, as it was. Returns the client it was
 * for. A failure only means the tender is added afresh.
 */
async function restoreToPipeline(
  opportunityId: string,
  orgId: string,
): Promise<string | null> {
  const supabase = getServiceSupabase();
  const { data: kept, error } = await supabase
    .from("removed_bids")
    .select("bid")
    .eq("opportunity_id", opportunityId)
    .eq("org_id", orgId)
    .maybeSingle();
  if (error) console.error("[bids] could not look back:", error.message);
  if (!kept) return null;
  const { error: addError } = await supabase
    .from("bid_pipeline")
    .upsert(kept.bid, {
      onConflict: "opportunity_id,org_id",
      ignoreDuplicates: true,
    });
  if (addError) {
    console.error("[bids] could not put back:", addError.message);
    return null;
  }
  await supabase
    .from("removed_bids")
    .delete()
    .eq("opportunity_id", opportunityId)
    .eq("org_id", orgId);
  return (kept.bid as { client_id?: string | null }).client_id ?? null;
}

export async function addToPipeline(
  opportunityId: string,
  orgId: string,
  clientId: string | null = null,
): Promise<BidPipelineRow> {
  const supabase = getServiceSupabase();
  const pastClient = await restoreToPipeline(opportunityId, orgId);
  // Saving a tender that is already on the board must not send it back to
  // "new-match", so status is only set by the column default on first insert.
  const { data, error } = await supabase
    .from("bid_pipeline")
    .upsert(
      {
        opportunity_id: opportunityId,
        org_id: orgId,
        // What was written for a client is about them, so it stays theirs.
        client_id: clientId ?? pastClient,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "opportunity_id,org_id" },
    )
    .select()
    .single();

  if (error) throw new Error(`Failed to add to pipeline: ${error.message}`);
  return data as BidPipelineRow;
}

/**
 * Starting a response puts the tender on My bids as "Writing". It never moves a
 * bid backwards, so one that was sent, won or dropped stays as it is.
 */
export async function markBidStarted(
  opportunityId: string,
  orgId: string,
): Promise<void> {
  const supabase = getServiceSupabase();
  await restoreToPipeline(opportunityId, orgId);
  const { error: addError } = await supabase.from("bid_pipeline").upsert(
    {
      opportunity_id: opportunityId,
      org_id: orgId,
      status: "in-progress",
    },
    { onConflict: "opportunity_id,org_id", ignoreDuplicates: true },
  );
  const { error: moveError } = await supabase
    .from("bid_pipeline")
    .update({ status: "in-progress", updated_at: new Date().toISOString() })
    .eq("opportunity_id", opportunityId)
    .eq("org_id", orgId)
    .in("status", ["new-match", "reviewing", "bid"]);
  // The questions are already saved, so a failure here mustn't fail the request.
  const error = addError ?? moveError;
  if (error) console.error("[bids] could not mark as started:", error.message);
}

// ── Organisation profiles ─────────────────────────────────────────────────────

/**
 * Rows read before migration 070 (or written by older seeds) lack the
 * business-credential columns. Default them here so every caller sees stable
 * shapes — arrays are arrays, scalars are null — instead of undefined.
 */
function mapProfileRow(row: OrganisationProfileRow): OrganisationProfileRow {
  return {
    ...row,
    website: row.website ?? null,
    vat_number: row.vat_number ?? null,
    registered_address: row.registered_address ?? null,
    incorporation_date: row.incorporation_date ?? null,
    sic_codes: row.sic_codes ?? [],
    trading_names: row.trading_names ?? [],
    employee_count: row.employee_count ?? null,
    key_people: row.key_people ?? [],
    memberships: row.memberships ?? [],
    frameworks: row.frameworks ?? [],
    policies: row.policies ?? [],
    manufacturer_approvals: row.manufacturer_approvals ?? [],
    carbon_reduction_plan: row.carbon_reduction_plan ?? null,
  };
}

/**
 * The firm's details, or null when it has none. Throws when they can't be read, so
 * the page that edits them never takes a failure for a new firm.
 */
export async function readOrgProfile(
  orgId: string,
): Promise<OrganisationProfileRow | null> {
  const { data, error } = await getServiceSupabase()
    .from("organisation_profiles")
    .select("*")
    .eq("org_id", orgId)
    .single();

  // PGRST116: no row.
  if (error?.code === "PGRST116") return null;
  if (error) throw new Error(`Failed to load profile: ${error.message}`);
  return mapProfileRow(data as OrganisationProfileRow);
}

/** For pages that can do without the details: null when they can't be read. */
export async function getOrgProfile(
  orgId: string,
): Promise<OrganisationProfileRow | null> {
  return readOrgProfile(orgId).catch(() => null);
}

export async function upsertOrgProfile(
  orgId: string,
  profile: Omit<
    OrganisationProfileRow,
    "id" | "org_id" | "created_at" | "updated_at"
  >,
): Promise<OrganisationProfileRow> {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from("organisation_profiles")
    .upsert(
      { ...profile, org_id: orgId, updated_at: new Date().toISOString() },
      { onConflict: "org_id" },
    )
    .select()
    .single();

  if (error) throw new Error(`Failed to save profile: ${error.message}`);
  return mapProfileRow(data as OrganisationProfileRow);
}

// ── Matches ───────────────────────────────────────────────────────────────────

export async function getMatchesForOrg(
  orgId: string,
  opportunityIds?: string[],
): Promise<OpportunityMatchRow[]> {
  const supabase = getServiceSupabase();
  let query = supabase
    .from("opportunity_matches")
    .select("*")
    .eq("org_id", orgId);
  if (opportunityIds?.length)
    query = query.in("opportunity_id", opportunityIds);

  const { data, error } = await query;
  if (error) throw new Error(`Failed to fetch matches: ${error.message}`);
  return (data ?? []) as OpportunityMatchRow[];
}
