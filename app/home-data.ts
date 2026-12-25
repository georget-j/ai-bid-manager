// Server-side data assembly for the home page. One round of parallel queries, each
// section individually guarded — a failed query degrades that section to fallback
// copy instead of crashing the page.
//
// The home page is about roofing tenders. Grant recommendations are on /my-grants;
// the only grants here are deadlines on applications the business has started.

import { POSTED_JOB_SOURCE } from "@/lib/posted-jobs";
import { getServiceSupabase } from "@/lib/supabase-service";
import { getRequestOrgId } from "@/lib/org";
import { isOperatorAccount } from "@/lib/admin-auth";
import {
  getOrgProfile,
  listCandidatesForProfile,
  listOpportunities,
} from "@/lib/procurement/data";
import { isInPlaces } from "@/lib/procurement/places";
import { scoreOpportunity } from "@/lib/procurement/scoring";
import type {
  OrganisationProfileRow,
  RecommendedAction,
} from "@/lib/procurement/types";
import { tenderFilterFor, whyNot } from "@/lib/firm-jobs";
import { listReopened, type Portal } from "@/lib/portals";
import { getSupplierPack } from "@/lib/supplier-pack/data";
import { reopenedFor } from "@/lib/supplier-pack/match";
import {
  nextDate,
  nextJobDate,
  nextMoment,
  ukDay,
  type NextDate,
} from "@/lib/bid-dates";
import { getMyTasks } from "@/lib/bid-team-store";
import { getBidDates } from "@/lib/bid-dates-store";
import { byDeadline, daysUntil, jobDaysLeft } from "@/lib/dates";
import {
  buildSetupFlow,
  missingBasics,
  type SetupFlow,
} from "@/lib/setup-flow";

const RECS_SAMPLE = 150;
const RECS_TOP = 3;
const GRANT_DEADLINE_WINDOW_DAYS = 14;
/** How soon a date on a won job is worth a place on the home page. */
const JOB_DATE_WINDOW_DAYS = 14;
const CLOSING_MAX = 5;
/** Enough to still find CLOSING_MAX after leaving out what doesn't suit the firm. */
const CLOSING_SAMPLE = 60;
const SECTION_TIMEOUT_MS = 5000;

/** One tender in "Best for you". */
export interface RecommendedItem {
  id: string;
  title: string;
  /** The buyer. */
  from: string | null;
  deadlineAt: string | null;
  /** How well it suits the firm. */
  action: RecommendedAction;
  /** One plain-English reason it matched. */
  reason: string | null;
  /** Where a firm has to be based to bid, when it matters. */
  localOnly: string | null;
  href: string;
}

/** A bid the firm is writing, or a job it won with a date coming up. */
export interface CurrentBid {
  id: string;
  title: string;
  from: string | null;
  daysLeft: number | null;
  /** A site visit or the like that comes before the deadline. */
  next: NextDate | null;
  won: boolean;
  /** What the signed-in person has to do on it, where a team shares it. */
  tasks?: string;
  /** Its answers are written on the job's own page. */
  onJobPage?: boolean;
}

/** One row in "Closing soonest". */
export interface ClosingItem {
  kind: "tender" | "grant";
  title: string;
  from: string | null;
  deadlineAt: string;
  daysLeft: number;
  href: string;
  /** Where a firm has to be based to bid, when it matters. */
  localOnly?: string | null;
}

export interface SourceStatus {
  name: string;
  display_name: string;
  enabled: boolean;
  last_successful_sync_at: string | null;
  last_error: string | null;
}

export interface HomeData {
  isOperator: boolean;
  hasProfile: boolean;
  setup: SetupFlow;
  /** null = the count failed. */
  openTenders: number | null;
  /** null = section query failed; [] = profile exists but nothing matched. */
  recommendations: RecommendedItem[] | null;
  closing: ClosingItem[] | null;
  /** Bids being written, whichever needs something soonest first. */
  currentBids: CurrentBid[];
  /** Supplier lists that were closed and now take firms again. */
  reopened: Portal[];
  /** Only fetched for operators; null for everyone else (and on failure). */
  sources: SourceStatus[] | null;
}

/** Resolve to null on rejection or timeout — sections degrade, the page never crashes. */
function safe<T>(p: Promise<T>, ms = SECTION_TIMEOUT_MS): Promise<T | null> {
  const timeout = new Promise<null>((resolve) => {
    const t = setTimeout(() => resolve(null), ms);
    // Don't hold the process open for the losing branch (no-op outside Node).
    t.unref?.();
  });
  return Promise.race([p.catch(() => null), timeout]);
}

// ── Recommendations ───────────────────────────────────────────────────────────

/** Same composition as /api/opportunities/recommendations: live tenders scored
 *  against the profile, saved-to-pipeline ones excluded, ranked fit then urgency. */
async function tenderRecommendations(
  orgId: string,
  profile: OrganisationProfileRow,
): Promise<RecommendedItem[]> {
  const supabase = getServiceSupabase();
  const [pipelineRes, candidates] = await Promise.all([
    supabase.from("bid_pipeline").select("opportunity_id").eq("org_id", orgId),
    listCandidatesForProfile(profile, RECS_SAMPLE),
  ]);
  const inPipeline = new Set(
    (pipelineRes.data ?? []).map((r) => r.opportunity_id),
  );

  return candidates
    .map((opp) => ({ opp, result: scoreOpportunity(opp, profile) }))
    .filter(
      (s) =>
        s.result.relevant &&
        s.result.leftOut === null &&
        s.result.recommendedAction !== "do-not-bid" &&
        !inPipeline.has(s.opp.id) &&
        (s.opp.deadline_at == null || jobDaysLeft(s.opp.deadline_at) >= 0),
    )
    .sort((a, b) => {
      if (b.result.fitScore !== a.result.fitScore)
        return b.result.fitScore - a.result.fitScore;
      const ad = a.opp.deadline_at ? jobDaysLeft(a.opp.deadline_at) : Infinity;
      const bd = b.opp.deadline_at ? jobDaysLeft(b.opp.deadline_at) : Infinity;
      return ad - bd;
    })
    .slice(0, RECS_TOP)
    .map(({ opp, result }) => ({
      id: opp.id,
      title: opp.title,
      from: opp.buyer_name,
      deadlineAt: opp.deadline_at,
      action: result.recommendedAction,
      reason: result.reasons[0] ?? null,
      localOnly: opp.local_only || null,
      href: `/opportunities/${opp.id}`,
    }));
}

// ── Carry on ──────────────────────────────────────────────────────────────────

/**
 * Bids the firm is writing that can still be sent, then jobs it has won with a date
 * coming up or money overdue.
 */
async function bidsInProgress(orgId: string): Promise<CurrentBid[]> {
  const { data, error } = await getServiceSupabase()
    .from("bid_pipeline")
    .select(
      "opportunity_id, status, opportunity:opportunities(title, buyer_name, deadline_at, source_name)",
    )
    .eq("org_id", orgId)
    .in("status", ["in-progress", "awaiting-review", "won"]);
  if (error) throw new Error(`Failed to load bids: ${error.message}`);

  const ids = (data ?? []).map((row) => row.opportunity_id as string);
  const [dates, tasks] = await Promise.all([
    getBidDates(orgId, ids).catch(() => null),
    getMyTasks(orgId, ids).catch(() => null),
  ]);
  const today = ukDay();

  const won = (data ?? [])
    .flatMap((row) => {
      const o = Array.isArray(row.opportunity)
        ? row.opportunity[0]
        : row.opportunity;
      const next = nextJobDate(
        dates?.get(row.opportunity_id as string) ?? [],
        today,
      );
      if (row.status !== "won" || !o || next?.days == null) return [];
      if (next.days > JOB_DATE_WINDOW_DAYS) return [];
      return [
        {
          id: row.opportunity_id as string,
          title: o.title as string,
          from: o.buyer_name as string | null,
          daysLeft: null,
          next,
          won: true,
        },
      ];
    })
    .sort((a, b) => a.next.days! - b.next.days!)
    .slice(0, RECS_TOP);

  const writing = (data ?? [])
    .filter((row) => row.status !== "won")
    .flatMap((row) => {
      const o = Array.isArray(row.opportunity)
        ? row.opportunity[0]
        : row.opportunity;
      if (!o) return [];
      const daysLeft = o.deadline_at ? jobDaysLeft(o.deadline_at) : null;
      if (daysLeft !== null && daysLeft < 0) return [];
      return [
        {
          id: row.opportunity_id as string,
          title: o.title as string,
          from: o.buyer_name as string | null,
          daysLeft,
          deadline: o.deadline_at as string | null,
          next: nextDate(dates?.get(row.opportunity_id as string) ?? [], today),
          won: false,
          tasks: tasks?.get(row.opportunity_id as string),
          onJobPage: o.source_name === POSTED_JOB_SOURCE,
        },
      ];
    })
    .sort(
      (a, b) =>
        // Only a few fit, so the ones waiting for this person come first.
        Number(Boolean(b.tasks)) - Number(Boolean(a.tasks)) ||
        byDeadline(
          nextMoment(a.deadline, a.next),
          nextMoment(b.deadline, b.next),
        ),
    )
    .slice(0, RECS_TOP);

  return [...writing, ...won];
}

// ── Lists that opened again ───────────────────────────────────────────────────

async function reopenedLists(
  orgId: string,
  profile: OrganisationProfileRow | null,
): Promise<Portal[]> {
  const lists = await listReopened();
  if (lists.length === 0) return [];
  const { list_progress } = await getSupplierPack(orgId);
  return reopenedFor(lists, {
    regions: profile?.regions ?? [],
    progress: list_progress,
  }).slice(0, RECS_TOP);
}

// ── Closing soonest ───────────────────────────────────────────────────────────

/**
 * Open roofing tenders: how many are on Find work, and the ones that close first,
 * without those that plainly don't suit the firm.
 */
async function openRoofingTenders(
  profile: OrganisationProfileRow | null,
): Promise<{
  total: number;
  items: ClosingItem[];
}> {
  const { total, opportunities } = await listOpportunities({
    status: "active",
    deadline: "open",
    anyOf: tenderFilterFor(profile),
    limit: CLOSING_SAMPLE,
  });
  const suitable = opportunities
    .filter(
      (t) =>
        !profile ||
        (!whyNot(t, profile) &&
          (profile.regions.length === 0 ||
            isInPlaces(t, profile.regions) !== false)),
    )
    .slice(0, CLOSING_MAX);
  return {
    total,
    items: suitable.flatMap((t) =>
      t.deadline_at
        ? [
            {
              kind: "tender" as const,
              title: t.title,
              from: t.buyer_name,
              deadlineAt: t.deadline_at,
              daysLeft: jobDaysLeft(t.deadline_at),
              localOnly: t.local_only || null,
              href: `/opportunities/${t.id}`,
            },
          ]
        : [],
    ),
  };
}

/** Deadlines on grant applications this business is working on. */
async function grantDeadlines(orgId: string): Promise<ClosingItem[]> {
  // Same query lib/grants/deadlines.ts uses for the digest, scoped to this org:
  // a grant application = a grant-linked draft still being worked.
  const { data, error } = await getServiceSupabase()
    .from("response_drafts")
    .select("id, rfp_title, grant:grants(title, funder_name, deadline_at)")
    .eq("org_id", orgId)
    .not("grant_id", "is", null)
    .neq("status", "archived")
    .in("stage", ["drafting", "submitted"]);
  if (error) throw new Error(`Failed to load applications: ${error.message}`);

  const items: ClosingItem[] = [];
  for (const row of data ?? []) {
    // Supabase types embedded relations as an array even for many-to-one joins.
    const g = Array.isArray(row.grant) ? row.grant[0] : row.grant;
    if (!g?.deadline_at) continue;
    const days = daysUntil(g.deadline_at);
    if (days < 0 || days > GRANT_DEADLINE_WINDOW_DAYS) continue;
    items.push({
      kind: "grant",
      title: g.title ?? row.rfp_title,
      from: g.funder_name ?? null,
      deadlineAt: g.deadline_at,
      daysLeft: days,
      href: `/rfp/drafts/${row.id}`,
    });
  }
  return items;
}

// ── Setup steps ───────────────────────────────────────────────────────────────

async function countRows(
  table: "documents" | "opportunity_questions" | "response_drafts",
  orgId: string,
): Promise<number> {
  const { count, error } = await getServiceSupabase()
    .from(table)
    .select("id", { count: "exact", head: true })
    .eq("org_id", orgId);
  if (error) throw new Error(`Failed to count ${table}: ${error.message}`);
  return count ?? 0;
}

/** A response is either questions on a tender, or a form the firm uploaded. */
async function hasStartedResponse(orgId: string): Promise<boolean> {
  const [questions, drafts] = await Promise.all([
    countRows("opportunity_questions", orgId),
    countRows("response_drafts", orgId),
  ]);
  return questions + drafts > 0;
}

// ── Operator: source sync status ──────────────────────────────────────────────

async function sourceStatuses(): Promise<SourceStatus[]> {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from("sources")
    .select("name, display_name, enabled, last_successful_sync_at, last_error")
    .order("display_name", { ascending: true });
  if (error) throw new Error(`Failed to load sources: ${error.message}`);
  return (data ?? []) as SourceStatus[];
}

// ── Assembly ──────────────────────────────────────────────────────────────────

export async function getHomeData(): Promise<HomeData> {
  const [orgId, isOperator] = await Promise.all([
    getRequestOrgId().catch(() => null),
    isOperatorAccount().catch(() => false),
  ]);

  // The profile gates the recommendations, so resolve it first.
  const profile = orgId ? await safe(getOrgProfile(orgId)) : null;

  const [
    open,
    recommendations,
    grantsDue,
    sources,
    docCount,
    started,
    currentBids,
    reopened,
  ] = await Promise.all([
    safe(openRoofingTenders(profile)),
    profile && orgId
      ? safe(tenderRecommendations(orgId, profile))
      : Promise.resolve([]),
    orgId ? safe(grantDeadlines(orgId)) : Promise.resolve([]),
    isOperator ? safe(sourceStatuses()) : Promise.resolve(null),
    orgId ? safe(countRows("documents", orgId)) : null,
    orgId ? safe(hasStartedResponse(orgId)) : null,
    orgId ? safe(bidsInProgress(orgId)) : null,
    orgId ? safe(reopenedLists(orgId, profile)) : null,
  ]);

  const setup = buildSetupFlow({
    profileExists: !!profile,
    missingBasics: missingBasics(profile),
    kbDocCount: docCount ?? 0,
    matchCount: recommendations?.length ?? 0,
    hasAnyDraft: started ?? false,
  });

  // A job the page already shows higher up isn't repeated under "Closing soonest".
  const shown = new Set([
    ...(currentBids ?? []).map((bid) => `/opportunities/${bid.id}`),
    ...(recommendations ?? []).map((job) => job.href),
  ]);

  return {
    isOperator,
    hasProfile: !!profile,
    setup,
    openTenders: open?.total ?? null,
    // No profile → empty arrays read as the "add your profile" teach state, not failure.
    recommendations,
    closing:
      open &&
      [...open.items, ...(grantsDue ?? [])]
        .filter((item) => !shown.has(item.href))
        .sort((a, b) => a.daysLeft - b.daysLeft),
    currentBids: currentBids ?? [],
    reopened: reopened ?? [],
    sources,
  };
}
