// The quote and safety plan saved for a job. Every query filters by org: the
// service role bypasses row-level security.

import { getServiceSupabase } from "@/lib/supabase-service";
import type { Quote } from "@/lib/quote";
import type { SafetyPlan } from "@/lib/safety-plan";

export interface JobPaperwork {
  quote: Quote | null;
  safety_plan: SafetyPlan | null;
}

export async function getJobPaperwork(
  orgId: string,
  opportunityId: string,
): Promise<JobPaperwork> {
  const { data, error } = await getServiceSupabase()
    .from("job_paperwork")
    .select("quote, safety_plan")
    .eq("org_id", orgId)
    .eq("opportunity_id", opportunityId)
    .maybeSingle();
  if (error) throw new Error(`Failed to load job paperwork: ${error.message}`);
  return (data as JobPaperwork | null) ?? { quote: null, safety_plan: null };
}

/** The firm's latest quote or plan on any other job, to start a new one from. */
export async function getLast<K extends keyof JobPaperwork>(
  kind: K,
  orgId: string,
  exceptOpportunityId: string,
): Promise<JobPaperwork[K]> {
  const { data, error } = await getServiceSupabase()
    .from("job_paperwork")
    .select("quote, safety_plan")
    .eq("org_id", orgId)
    .neq("opportunity_id", exceptOpportunityId)
    .not(kind, "is", null)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Failed to load job paperwork: ${error.message}`);
  return ((data as JobPaperwork | null)?.[kind] ?? null) as JobPaperwork[K];
}

/** Saves only what is given, and creates the row the first time. */
export async function saveJobPaperwork(
  orgId: string,
  opportunityId: string,
  fields: Partial<JobPaperwork>,
): Promise<void> {
  const { error } = await getServiceSupabase()
    .from("job_paperwork")
    .upsert(
      {
        ...fields,
        org_id: orgId,
        opportunity_id: opportunityId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "org_id,opportunity_id" },
    );
  if (error) throw new Error(`Failed to save job paperwork: ${error.message}`);
}
