import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getRequestOrgId } from "@/lib/org";
import {
  OWN_JOB_CPV,
  OWN_JOB_SOURCE,
  OwnJobSchema,
  toOwnJobRow,
} from "@/lib/own-jobs";
import { addToPipeline } from "@/lib/procurement/data";
import { checkRateLimit } from "@/lib/rate-limit";
import { getServiceSupabase } from "@/lib/supabase-service";

/** Add a job of the firm's own and put it on My bids. */
export async function POST(request: NextRequest) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const limited = await checkRateLimit(request, "own_jobs");
  if (limited) return limited;

  const parsed = OwnJobSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0].message },
      { status: 400 },
    );
  }

  const supabase = getServiceSupabase();
  const { data: job, error } = await supabase
    .from("opportunities")
    .insert({
      ...toOwnJobRow(parsed.data),
      added_by_org_id: orgId,
      source_name: OWN_JOB_SOURCE,
      source_notice_id: randomUUID(),
      procurement_stage: "tender",
      status: "active",
      cpv_codes: [OWN_JOB_CPV],
    })
    .select("id")
    .single();
  if (error) {
    console.error("[own-jobs] could not add:", error.message);
    return NextResponse.json(
      { error: "That didn't save. Try again." },
      { status: 500 },
    );
  }

  try {
    await addToPipeline(job.id, orgId);
  } catch (err) {
    // Off My bids, nobody could find it again.
    console.error("[own-jobs] could not put on My bids:", err);
    await supabase
      .from("opportunities")
      .delete()
      .eq("id", job.id)
      .eq("added_by_org_id", orgId);
    return NextResponse.json(
      { error: "That didn't save. Try again." },
      { status: 500 },
    );
  }
  return NextResponse.json({ id: job.id });
}
