// Server-side data assembly for the home page. One round of parallel queries, each
// section individually guarded — a failed query degrades that section to fallback
// copy instead of crashing the page.
//
// The home page is about roofing tenders. Grant recommendations are on /my-grants;
// the only grants here are deadlines on applications the business has started.

import { getServiceSupabase } from "@/lib/supabase-service";
import { getRequestOrgId } from "@/lib/org";
import { getIsOperator } from "@/lib/admin-auth";
import {
  getOrgProfile,
  listCandidatesForProfile,
  listOpportunities,
} from "@/lib/procurement/data";
import { scoreOpportunity } from "@/lib/procurement/scoring";
import type { OrganisationProfileRow } from "@/lib/procurement/types";
import { FOCUS_TENDER_FILTER } from "@/lib/focus";
import { daysUntil } from "@/lib/dates";
import {
  buildSetupFlow,
  profileCompletenessPct,
  type SetupFlow,
} from "@/lib/setup-flow";

const RECS_SAMPLE = 150;
const RECS_TOP = 3;
const GRANT_DEADLINE_WINDOW_DAYS = 14;
const CLOSING_MAX = 6;
const SECTION_TIMEOUT_MS = 5000;

/** One tender in "Matched to you". */
export interface RecommendedItem {
  id: string;
  title: string;
  /** The buyer. */
  from: string | null;
  deadlineAt: string | null;
  /** 0–100 match score. */
  score: number;
  /** One plain-English reason it matched. */
  reason: string | null;
  href: string;
}

/** One row in "Closing soonest". */
export interface ClosingItem {
  kind: "tender" | "grant";
  title: string;
  from: string | null;
  deadlineAt: string;
  daysLeft: number;
  href: string;
}

export interface HomeCounts {
  /** null = the count query failed (render "—"). */
  openTenders: number | null;
  evidenceDocs: number | null;
  matchesThisWeek: number | null;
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
  counts: HomeCounts;
  /** null = section query failed; [] = profile exists but nothing matched. */
  recommendations: RecommendedItem[] | null;
  closing: ClosingItem[] | null;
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
        s.result.fitScore > 0 &&
        !inPipeline.has(s.opp.id) &&
        (s.opp.deadline_at == null || daysUntil(s.opp.deadline_at) >= 0),
    )
    .sort((a, b) => {
      if (b.result.fitScore !== a.result.fitScore)
        return b.result.fitScore - a.result.fitScore;
      const ad = a.opp.deadline_at ? daysUntil(a.opp.deadline_at) : Infinity;
      const bd = b.opp.deadline_at ? daysUntil(b.opp.deadline_at) : Infinity;
      return ad - bd;
    })
    .slice(0, RECS_TOP)
    .map(({ opp, result }) => ({
      id: opp.id,
      title: opp.title,
      from: opp.buyer_name,
      deadlineAt: opp.deadline_at,
      score: result.fitScore,
      reason: result.reasons[0] ?? null,
      href: `/opportunities/${opp.id}`,
    }));
}

// ── Closing soonest ───────────────────────────────────────────────────────────

/** Open roofing tenders: how many, and the ones that close first. */
async function openRoofingTenders(): Promise<{
  total: number;
  items: ClosingItem[];
}> {
  const { total, opportunities } = await listOpportunities({
    status: "active",
    deadline: "open",
    anyOf: FOCUS_TENDER_FILTER,
    limit: CLOSING_MAX,
  });
  return {
    total,
    items: opportunities.flatMap((t) =>
      t.deadline_at
        ? [
            {
              kind: "tender" as const,
              title: t.title,
              from: t.buyer_name,
              deadlineAt: t.deadline_at,
              daysLeft: daysUntil(t.deadline_at),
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

// ── Counts ────────────────────────────────────────────────────────────────────

/** Cheap head-only counts for this org; each one degrades to null on its own. */
async function orgCounts(
  orgId: string | null,
): Promise<Omit<HomeCounts, "openTenders">> {
  if (!orgId) return { evidenceDocs: 0, matchesThisWeek: 0 };
  const supabase = getServiceSupabase();
  const weekAgoIso = new Date(Date.now() - 7 * 86_400_000).toISOString();

  const count = async (q: PromiseLike<{ count: number | null }>) => {
    const { count: n } = await q;
    return n ?? 0;
  };

  const [evidenceDocs, matchesThisWeek] = await Promise.all([
    safe(
      count(
        supabase
          .from("documents")
          .select("id", { count: "exact", head: true })
          .eq("org_id", orgId),
      ),
    ),
    safe(
      count(
        supabase
          .from("alert_matches")
          .select("id", { count: "exact", head: true })
          .eq("org_id", orgId)
          .gte("matched_at", weekAgoIso),
      ),
    ),
  ]);
  return { evidenceDocs, matchesThisWeek };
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
    getIsOperator().catch(() => false),
  ]);

  // The profile gates the recommendations, so resolve it first.
  const profile = orgId ? await safe(getOrgProfile(orgId)) : null;

  const [counts, open, recommendations, grantsDue, sources, draftCount] =
    await Promise.all([
      orgCounts(orgId),
      safe(openRoofingTenders()),
      profile && orgId
        ? safe(tenderRecommendations(orgId, profile))
        : Promise.resolve([]),
      orgId ? safe(grantDeadlines(orgId)) : Promise.resolve([]),
      isOperator ? safe(sourceStatuses()) : Promise.resolve(null),
      orgId
        ? safe(
            (async () => {
              const { count } = await getServiceSupabase()
                .from("response_drafts")
                .select("id", { count: "exact", head: true })
                .eq("org_id", orgId)
                .neq("status", "archived");
              return count ?? 0;
            })(),
          )
        : Promise.resolve(0),
    ]);

  const setup = buildSetupFlow({
    profileExists: !!profile,
    profileCompletenessPct: profileCompletenessPct(profile),
    kbDocCount: counts.evidenceDocs ?? 0,
    matchCount: recommendations?.length ?? 0,
    hasAnyDraft: (draftCount ?? 0) > 0,
  });

  return {
    isOperator,
    hasProfile: !!profile,
    setup,
    counts: { ...counts, openTenders: open?.total ?? null },
    // No profile → empty arrays read as the "add your profile" teach state, not failure.
    recommendations,
    closing:
      open &&
      [...open.items, ...(grantsDue ?? [])].sort(
        (a, b) => a.daysLeft - b.daysLeft,
      ),
    sources,
  };
}
