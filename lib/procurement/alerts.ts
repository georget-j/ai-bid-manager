import { getServiceSupabase } from "@/lib/supabase-service";
import { matchCpvCodes } from "./cpv";
import { isInPlaces } from "./places";
import type { OpportunityRow } from "./types";

export interface AlertRule {
  id: string;
  org_id: string;
  name: string;
  keywords: string[];
  cpv_codes: string[];
  regions: string[];
  buyers: string[];
  min_value: number | null;
  max_value: number | null;
  stages: string[];
  enabled: boolean;
  channel: string;
  created_at: string;
  updated_at: string;
}

export interface AlertMatch {
  id: string;
  alert_rule_id: string;
  opportunity_id: string;
  org_id: string;
  seen: boolean;
  matched_at: string;
}

/** Ids go in the address of a request, which can only be so long. */
export const IDS_PER_REQUEST = 100;

export function inGroups<T>(items: T[], size = IDS_PER_REQUEST): T[][] {
  const groups: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    groups.push(items.slice(i, i + size));
  }
  return groups;
}

/** Can someone still bid for it, or get ready to? */
function isOpenWork(opp: OpportunityRow): boolean {
  if (["award", "contract", "implementation"].includes(opp.procurement_stage))
    return false;
  if (["closed", "awarded", "cancelled"].includes(opp.status)) return false;
  return !opp.deadline_at || Date.parse(opp.deadline_at) >= Date.now();
}

/** Returns true if the opportunity matches the alert rule criteria. */
export function matchesRule(opp: OpportunityRow, rule: AlertRule): boolean {
  const text =
    `${opp.title} ${opp.lot_titles ?? ""} ${opp.description ?? ""}`.toLowerCase();

  // Keywords: any match
  if (rule.keywords.length > 0) {
    const hit = rule.keywords.some((kw) => text.includes(kw.toLowerCase()));
    if (!hit) return false;
  }

  // CPV codes: any match at or below a chosen code. Wider categories are left
  // out so an alert for one trade isn't sent every construction notice.
  if (rule.cpv_codes.length > 0) {
    const { within } = matchCpvCodes(opp.cpv_codes ?? [], rule.cpv_codes);
    if (within.length === 0) return false;
  }

  // Regions: any match
  if (rule.regions.length > 0) {
    // A notice that doesn't say where still counts. Missing work is worse.
    if (isInPlaces(opp, rule.regions) === false) return false;
  }

  // Buyers: any match (substring)
  if (rule.buyers.length > 0) {
    const oppBuyer = (opp.buyer_name ?? "").toLowerCase();
    const hit = rule.buyers.some((b) => oppBuyer.includes(b.toLowerCase()));
    if (!hit) return false;
  }

  // Stages: any match. With none chosen, only work that is still open.
  if (rule.stages.length > 0) {
    if (!rule.stages.includes(opp.procurement_stage)) return false;
  } else if (!isOpenWork(opp)) {
    return false;
  }

  // Value range
  const value = opp.value_amount ? Number(opp.value_amount) : null;
  if (value !== null) {
    if (rule.min_value != null && value < rule.min_value) return false;
    if (rule.max_value != null && value > rule.max_value) return false;
  }

  return true;
}

/**
 * Run all enabled alert rules for all orgs against a batch of newly
 * upserted opportunities. Inserts alert_matches rows for hits.
 * Called from the sync engine after upserts complete.
 */
export async function matchAlertsForOpportunities(
  opportunityIds: string[],
): Promise<{ matched: number }> {
  if (opportunityIds.length === 0) return { matched: 0 };

  const supabase = getServiceSupabase();

  const { data: rules, error: rulesError } = await supabase
    .from("alert_rules")
    .select("*")
    .eq("enabled", true);
  if (rulesError)
    throw new Error(`Failed to load alert rules: ${rulesError.message}`);
  if (!rules?.length) return { matched: 0 };

  let matched = 0;
  for (const ids of inGroups(opportunityIds)) {
    const { data: opps, error: oppsError } = await supabase
      .from("opportunities")
      .select("*")
      .is("added_by_org_id", null)
      .is("replaced_by", null)
      .in("id", ids);
    if (oppsError)
      throw new Error(
        `Failed to load notices for alerts: ${oppsError.message}`,
      );

    const rows = (rules as AlertRule[]).flatMap((rule) =>
      ((opps ?? []) as OpportunityRow[])
        .filter((opp) => matchesRule(opp, rule))
        .map((opp) => ({
          alert_rule_id: rule.id,
          opportunity_id: opp.id,
          org_id: rule.org_id,
          matched_at: new Date().toISOString(),
        })),
    );
    if (rows.length === 0) continue;

    // Ignore duplicates
    const { error } = await supabase.from("alert_matches").upsert(rows, {
      onConflict: "alert_rule_id,opportunity_id",
      ignoreDuplicates: true,
    });
    if (error)
      throw new Error(`Failed to save alert matches: ${error.message}`);
    matched += rows.length;
  }

  return { matched };
}
