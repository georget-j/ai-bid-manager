// Keeps what the AI made of each job for each firm. A job is only read again when the
// job or the firm's details change, so most visits cost nothing.
//
// Nothing here throws. Without an answer the job is ranked by the rules alone.

import { fitKey, JobFitSchema, type FitFirm, type JobFit } from "@/lib/job-fit";
import { readFits } from "@/lib/job-fit-ai";
import type { OpportunityRow } from "@/lib/procurement/types";
import { withinOrgLimit } from "@/lib/rate-limit";
import { getServiceSupabase } from "@/lib/supabase-service";

/** The most to read at once. The rest are read on the next visit. */
const MAX_JOBS = 60;

export type Fits = Map<string, JobFit>;

/** What we already have for these jobs, leaving out answers that no longer hold. */
export async function keptFits(
  orgId: string,
  firm: FitFirm,
  jobs: OpportunityRow[],
): Promise<Fits> {
  const fits: Fits = new Map();
  if (jobs.length === 0) return fits;
  const { data, error } = await getServiceSupabase()
    .from("job_fits")
    .select("opportunity_id, key, fit")
    .eq("org_id", orgId)
    .in(
      "opportunity_id",
      jobs.map((j) => j.id),
    );
  if (error) console.error("[job-fit] could not read:", error.message);
  const byJob = new Map((data ?? []).map((r) => [r.opportunity_id, r]));
  for (const job of jobs) {
    const row = byJob.get(job.id);
    if (!row || row.key !== fitKey(job, firm)) continue;
    const fit = JobFitSchema.safeParse(row.fit);
    if (fit.success) fits.set(job.id, fit.data);
  }
  return fits;
}

/** Reads the jobs that have no answer yet and adds them to `kept`. */
export async function readMissingFits(
  orgId: string,
  firm: FitFirm,
  jobs: OpportunityRow[],
  kept: Fits,
): Promise<Fits> {
  const missing = jobs.filter((j) => !kept.has(j.id)).slice(0, MAX_JOBS);
  if (missing.length === 0) return kept;
  if (!(await withinOrgLimit(orgId, "job_fit"))) return kept;

  const found = await readFits(firm, missing);
  if (found.size > 0) {
    const now = new Date().toISOString();
    const { error } = await getServiceSupabase()
      .from("job_fits")
      .upsert(
        missing.flatMap((job) => {
          const fit = found.get(job.id);
          return fit
            ? {
                org_id: orgId,
                opportunity_id: job.id,
                key: fitKey(job, firm),
                fit,
                judged_at: now,
              }
            : [];
        }),
        { onConflict: "org_id,opportunity_id" },
      );
    if (error) console.error("[job-fit] could not keep:", error.message);
  }
  return new Map([...kept, ...found]);
}

/** The answer for one job, read now if we don't have it. */
export async function fitFor(
  orgId: string,
  firm: FitFirm,
  job: OpportunityRow,
): Promise<JobFit | undefined> {
  const kept = await keptFits(orgId, firm, [job]);
  return (await readMissingFits(orgId, firm, [job], kept)).get(job.id);
}
